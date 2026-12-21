// A thin wrapper over fetch for the app's JSON API. Each call resolves with the parsed response body (or null
// when it is empty) and rejects on a non-2xx response or a network failure, which is what the app relied on.
async function request(method, url, { body, ...init } = {}) {
  const res = await fetch(url, {
    method,
    ...init,
    headers: body === undefined ? init.headers : { 'Content-Type': 'application/json', ...init.headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) {
    const error = new Error(`${method} ${url} failed with status ${res.status}`)
    error.status = res.status
    throw error
  }
  const text = await res.text()
  return text ? JSON.parse(text) : null
}

export const api = {
  get: (url, init) => request('GET', url, init),
  post: (url, body) => request('POST', url, { body }),
  patch: (url, body) => request('PATCH', url, { body }),
  delete: url => request('DELETE', url),
}
