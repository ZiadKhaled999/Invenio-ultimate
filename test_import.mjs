import('invenio-sdk').then(m => {
  console.log('keys:', Object.keys(m));
  const sdk = new m.Invenio({ timeout: 5000 });
  console.log('providers count:', sdk.getProviders().length);
  return sdk.search({ query: 'avatar', type: 'Movie' });
}).then(r => {
  console.log('search results:', r.length);
  console.log(JSON.stringify(r.slice(0,2)));
}).catch(e => console.error('ERR', e));
