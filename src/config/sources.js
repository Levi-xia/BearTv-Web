/**
 * CMS request format. Concrete source URLs are deployment configuration and
 * must come from local import, runtime configuration or build-time values.
 */
export const API_CONFIG = {
  search: {
    path: '?ac=videolist&wd=',
    pagePath: '?ac=videolist&wd={query}&pg={page}',
    maxPages: 50,
    headers: {
      Accept: 'application/json',
    },
  },
  detail: {
    path: '?ac=videolist&ids=',
    headers: {
      Accept: 'application/json',
    },
  },
}
