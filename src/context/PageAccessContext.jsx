import { createContext, useContext, useEffect, useMemo } from "react";
import { useLocation } from "react-router-dom";
import { pageKeyForPath } from "../lib/pageAccess";
import { useGetPageAccessSettingsQuery } from "../store/contentApi";

const PageAccessContext = createContext(null);

// eslint-disable-next-line react-refresh/only-export-components
export function usePageAccess() {
  const context = useContext(PageAccessContext);
  if (!context) {
    throw new Error("usePageAccess must be used within PageAccessProvider");
  }
  return context;
}

export function PageAccessProvider({ children }) {
  const { pathname } = useLocation();
  const query = useGetPageAccessSettingsQuery(undefined, {
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
    pollingInterval: 30_000,
  });

  const { refetch } = query;

  useEffect(() => {
    if (pageKeyForPath(pathname)) refetch();
  }, [pathname, refetch]);

  const value = useMemo(
    () => ({
      policy: query.data ?? null,
      loading: !query.data && (query.isLoading || query.isFetching),
      fetching: query.isFetching,
      error: !query.data && query.isError ? query.error : null,
      refetch: query.refetch,
    }),
    [query.data, query.error, query.isError, query.isFetching, query.isLoading, query.refetch],
  );

  return <PageAccessContext.Provider value={value}>{children}</PageAccessContext.Provider>;
}
