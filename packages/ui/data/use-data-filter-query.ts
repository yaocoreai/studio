import { useMemo, useState } from 'react'
import {
  readDataFilterSearch,
  restoreLocalFilterValues,
  writeDataFilterSearch,
  type AppDataFilterSearchField,
} from './data-filter-search'
import type { AppDataFilterUrlQuery, FilterNavigation } from './types'

/** Keep local fields out of a caller-owned query string. Omit navigation for in-memory filters. */
export function useAppDataFilterQuery<T extends object>({
  defaults,
  fields,
  navigation,
  urlQuery = true,
}: {
  defaults: T
  fields: readonly AppDataFilterSearchField[]
  navigation?: FilterNavigation
  urlQuery?: AppDataFilterUrlQuery
}) {
  const param =
    navigation && urlQuery !== false
      ? (typeof urlQuery === 'string' && urlQuery) || 'filters'
      : undefined
  const search = param ? (new URLSearchParams(navigation?.search).get(param) ?? undefined) : undefined
  const [applied, apply] = useState<{ param?: string; values: T }>()
  const submitted = applied?.param === param ? applied?.values : undefined
  const urlValues = useMemo(
    () => readDataFilterSearch(search, defaults, fields),
    [search, defaults, fields],
  )
  const values = useMemo(
    () =>
      param && submitted
        ? restoreLocalFilterValues(urlValues, submitted, fields)
        : (submitted ?? urlValues),
    [param, submitted, urlValues, fields],
  )
  function commit(next?: T) {
    if (navigation && param) {
      const params = new URLSearchParams(navigation.search)
      const value = next && writeDataFilterSearch(next, defaults, fields)
      if (value === undefined) params.delete(param)
      else params.set(param, value)
      navigation.replace(params.size ? '?' + params.toString() : '')
    }
    apply(next ? { param, values: next } : undefined)
  }
  return { search, urlValues, values, setValues: (values: T) => commit(values), reset: () => commit() }
}
