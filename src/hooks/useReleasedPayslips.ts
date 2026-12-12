import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api } from '../services/api';
import { useDataVersion } from '../services/dataSync';

/** The months HR has released ("activated") to this employee, newest first. `null` while loading. */
export function useReleasedPayslips(empCode: string | undefined, enabled: boolean): string[] | null {
  const [months, setMonths] = useState<string[] | null>(null);
  const { pathname } = useLocation(); // re-check whenever the employee moves around, so a new release shows up
  const dataVersion = useDataVersion();

  useEffect(() => {
    if (!enabled || !empCode) { setMonths(null); return; }
    let alive = true;
    api.getPayslipActivation(empCode)
      .then((r) => { if (alive) setMonths([...r.months].sort().reverse()); })
      .catch(() => { if (alive) setMonths([]); });
    return () => { alive = false; };
  }, [empCode, enabled, pathname, dataVersion]);

  return months;
}
