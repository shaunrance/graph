// The server authenticates editor requests; no shared password is sent to browsers.
window.graphEditable = location.pathname === '/graph/edit' || location.pathname.startsWith('/graph/edit/');
let graphVersion;
async function loadGraphData() {
  const response = await fetch('/graph/api/data', {cache:'no-store'});
  if (!response.ok) throw new Error('Could not load the graph. Please reload to try again.');
  graphVersion = response.headers.get('ETag');
  return response.json();
}
async function saveGraphData(data) {
  if (!window.graphEditable || !graphVersion) throw new Error('Open the editor and load the graph before saving.');
  let response;
  try {
    response = await fetch('/graph/edit/api/data', {
      method:'POST', credentials:'same-origin', redirect:'error',
      headers:{'Content-Type':'application/json','If-Match':graphVersion}, body:JSON.stringify(data)
    });
  } catch {
    throw new Error('Save was not confirmed. Reload to check the saved graph and renew your sign-in before trying again.');
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Save was not confirmed. Reload and sign in again.');
  graphVersion = response.headers.get('ETag');
  return result;
}
