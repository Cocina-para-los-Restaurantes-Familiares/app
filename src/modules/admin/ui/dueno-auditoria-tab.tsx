import React from 'react';
import { AuditLog } from '../../../types';

interface Props {
  auditLogs: AuditLog[];
}

export const DuenoAuditoriaTab: React.FC<Props> = ({ auditLogs }) => (
  <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
    <h3 className="text-sm font-bold text-slate-200 mb-3">
      Bitácora de Auditoría ({auditLogs.length} eventos recientes)
    </h3>
    <div className="max-h-96 overflow-y-auto space-y-1.5 font-mono text-xs">
      {auditLogs.map((log) => (
        <div
          key={log.id}
          className="flex flex-wrap items-center justify-between gap-2 rounded bg-slate-950/60 px-3 py-1.5 border border-slate-800/80"
        >
          <div className="flex items-center gap-2">
            <span className="text-slate-500">#{log.event_seq}</span>
            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-amber-300">
              {log.action}
            </span>
            <span className="text-slate-300">{log.detail}</span>
          </div>
          <span className="text-[11px] text-slate-500">
            {log.user_name ?? 'Sistema'} ({log.active_role ?? '-'})
          </span>
        </div>
      ))}
    </div>
  </div>
);
