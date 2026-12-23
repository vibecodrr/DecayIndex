"""Export active OSM wind turbine locations without interpreting equipment size as height."""
import sys, duckdb
from pathlib import Path
src=Path(sys.argv[1])
db=duckdb.connect()
db.execute('set threads=2')
db.execute("set memory_limit='550MB'")
db.read_parquet(str(src)).create_view('generators')
db.sql("""select osm_type,osm_id,round((bbox.ymin+bbox.ymax)/2,5),round((bbox.xmin+bbox.xmax)/2,5)
from generators where origin='osm' and lifecycle='active' and source='wind'
and method='wind_turbine' and osm_type='node'
and coalesce(tags['access'],'yes') in ('yes','public','permissive')
and tags['military'] is null and coalesce(tags['location'],'') not in ('indoor','roof','rooftop')
and (output_mw is null or output_mw>=0.1)""").write_csv(str(src.with_name('osm-wind_turbine.tsv')),sep='\t',header=False)
