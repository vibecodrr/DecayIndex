"""Read only active, unrestricted OSM telecom structures from the GMWID GeoParquet extract."""
from pathlib import Path
import sys, duckdb
path=Path(sys.argv[1])
con=duckdb.connect()
con.execute("set threads=2")
con.execute("set memory_limit='550MB'")
con.read_parquet(str(path)).create_view("masts")
sql="""select left(osm_type,1)||osm_id as id,round((bbox.ymin+bbox.ymax)*50000)::int as y,
 round((bbox.xmin+bbox.xmax)*50000)::int as x,
 case when type='mast' then 'mast' else 'communication_tower' end as kind
 from masts where origin='osm' and lifecycle='active' and osm_type in ('node','way','relation')
 and type in ('mast','tower','communications_tower') and coalesce(tower_type,'communication') in ('communication','radio','broadcasting')
 and coalesce(tags['access'],'yes') in ('yes','public','permissive') and tags['military'] is null
 and coalesce(tags['location'],'') not in ('roof','rooftop','indoor','underground')
 and tags['building'] is null and tags['demolished'] is null and tags['disused'] is null"""
con.sql(sql).write_csv(str(path.with_name('telecom.csv')),header=False)
