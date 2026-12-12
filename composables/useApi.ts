import type { ApiResponse } from '#shared/types/api'

/** Typed GET against our own API using the standard envelope, forwarding cookies during SSR. */
export function useApiGet<T>(key: string | (() => string), url: string | (() => string), query?: () => Record<string, unknown>) {
  const headers = useRequestHeaders(['cookie'])
  return useAsyncData<ApiResponse<T>>(
    key,
    () =>
      $fetch<ApiResponse<T>>(typeof url === 'function' ? url() : url, {
        headers,
        query: query?.(),
        ignoreResponseError: true,
      }),
    { watch: query ? [query] : undefined },
  )
}
