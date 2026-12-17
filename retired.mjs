// Former Windows clients must never authenticate against the old key store.
export default {
  fetch() {
    return Response.json(
      { error: 'The desktop service has retired. Join DecayIndex at https://decayindex.co.uk/' },
      { status: 410, headers: { 'Cache-Control': 'no-store' } },
    )
  },
}
