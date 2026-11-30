/**
 * R2.0 Phase 5 (IMPL-ICA-UIR2-PHASE5-R1.0) — governance summary card for the
 * Administration workspace frame. Read-only aggregation of REAL signals:
 * identity/role (AuthContext), AI egress consent, backup count and recent
 * audit-event volume. Each source degrades independently to `—`; actions stay
 * in their existing sections (this card only links).
 */
import { Link } from 'react-router-dom';
import { useAsync } from '../../hooks/useAsync';
import { backend } from '../../services/backend';
import { useAuth } from '../../auth/AuthContext';
import { Badge, Loading } from '../ui';

/** Promise.allSettled wrapper: one failed source must not sink the others. */
type Sources = {
  egress: { consent_granted: boolean } | null;
  backups: { length: number } | null;
  audit: { length: number } | null;
};

export function GovernanceSummaryCard() {
  const { user } = useAuth();
  const sources = useAsync<Sources>(async () => {
    const [egress, backups, audit] = await Promise.allSettled([
      backend.settings.getAiEgress(),
      backend.settings.listBackups(),
      backend.settings.listAuditEvents({ limit: 50 }),
    ]);
    return {
      egress: egress.status === 'fulfilled' ? egress.value : null,
      backups: backups.status === 'fulfilled' ? backups.value : null,
      audit: audit.status === 'fulfilled' ? audit.value : null,
    };
  }, []);

  return (
    <section className="card governance-summary" aria-label="治理总览">
      <div className="card-head">
        <h2>治理总览</h2>
        <span className="muted small">只读汇总；操作在各分区进行。</span>
      </div>
      {sources.loading && <Loading />}
      {sources.error && (
        <p className="muted small">总览数据部分不可用，请到对应分区查看。</p>
      )}
      {sources.data && (
        <div className="kv">
          <div>
            <span className="k">当前身份</span>
            <span className="v">
              {user?.email ? user.display_name || user.email : '本地模式'}
            </span>
          </div>
          <div>
            <span className="k">角色</span>
            <span className="v">{user?.role ?? '—'}</span>
          </div>
          <div>
            <span className="k">AI 出网</span>
            <span className="v">
              {sources.data.egress ? (
                <Badge tone={sources.data.egress.consent_granted ? 'ok' : 'warn'}>
                  {sources.data.egress.consent_granted ? '已同意' : '未同意'}
                </Badge>
              ) : (
                '—'
              )}
            </span>
          </div>
          <div>
            <span className="k">备份份数</span>
            <span className="v num">
              {sources.data.backups ? sources.data.backups.length : '—'}
            </span>
          </div>
          <div>
            <span className="k">近期审计事件</span>
            <span className="v num">
              {sources.data.audit ? `${sources.data.audit.length} 条（≤50）` : '—'}
            </span>
          </div>
        </div>
      )}
      <div className="actions">
        <Link className="btn" to="/settings?section=privacy">隐私与安全</Link>
        <Link className="btn" to="/settings?section=data-backup">数据与备份</Link>
        <Link className="btn" to="/settings?section=audit">审计日志</Link>
      </div>
    </section>
  );
}
