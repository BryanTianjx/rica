import { Link } from 'react-router-dom';
import { PageHeader } from '../app/layout/PageHeader';
import { useAsync } from '../hooks/useAsync';
import { backend } from '../services/backend';
import { EmptyState, ErrorBox, Loading, LocalTime, Stat, StatusBadge } from '../components/ui';
import { MonthCalendar } from '../components/dashboard/MonthCalendar';
import { CANDIDATE_STATUSES, toneForStatus } from '../shared/statusVocabulary';

/**
 * R2.0 Phase 2 (IMPL-ICA-UIR2-PHASE2-R1.0) — Overview workspace.
 * Task-oriented daily entry: real KPIs from /dashboard, a pipeline bar driven
 * by `candidate_status_counts` over the REAL 9-state candidate vocabulary
 * (no invented stages), priority follow-ups, calendar and recent activity.
 * No "AI recommendations" block: there is no data source for it (Phase 0 §4);
 * the pending-draft KPI is the honest AI entry.
 */
export function DashboardPage() {
  const { data, error, loading, reload } = useAsync(() => backend.dashboard.get(), []);

  if (loading) return <Loading />;
  if (error) return <ErrorBox message={error} />;
  if (!data) return <EmptyState message="没有可显示的数据" />;

  // Backend may report legacy/unknown statuses too; count them for the bar's integrity.
  const knownTotal = Object.values(data.candidate_status_counts).reduce(
    (sum, count) => sum + count,
    0,
  );
  const hasPipeline = knownTotal > 0;
  const pendingShown = data.pending_follow_ups.slice(0, 5);

  return (
    <>
      <PageHeader
        title="工作总览"
        description={<p>所有统计均来自本地数据库实时计算。</p>}
        actions={
          <>
            <button onClick={reload}>刷新</button>
            <Link className="btn primary" to="/candidates">
              新增候选人
            </Link>
          </>
        }
      />

      <div className="grid cols-4 mb-16">
        <Stat value={data.candidate_total} label="候选人总数" to="/candidates" />
        <Stat
          value={data.active_follow_up_count}
          label="进行中的跟进"
          hint="待处理 / 可跟进 / 草稿中 / 待审核"
          to="/follow-ups"
        />
        <Stat value={data.pending_draft_count} label="待审核草稿" to="/drafts" />
        <Stat
          value={data.open_position_count}
          label={`开放岗位（共 ${data.position_total}）`}
          to="/positions"
        />
      </div>

      <div className="grid cols-2">
        <section className="card">
          <div className="card-head">
            <h2>招聘管线</h2>
            <span className="muted small num">共 {knownTotal} 人</span>
          </div>
          {!hasPipeline ? (
            <EmptyState message="还没有候选人" />
          ) : (
            <>
              <div className="pipeline-bar" role="img" aria-label="候选人状态分布">
                {CANDIDATE_STATUSES.map((status) => {
                  const count = data.candidate_status_counts[status] ?? 0;
                  if (count === 0) return null;
                  const pct = Math.round((count / knownTotal) * 100);
                  // Inline ternary with static literals per branch (C1 gate).
                  const tone = toneForStatus(status);
                  return (
                    <div
                      key={status}
                      className={
                        tone === 'ok'
                          ? 'pipeline-segment ok'
                          : tone === 'warn'
                            ? 'pipeline-segment warn'
                            : tone === 'bad'
                              ? 'pipeline-segment bad'
                              : 'pipeline-segment default'
                      }
                      style={{ width: `${pct}%` }}
                      title={`${status}：${count}`}
                    />
                  );
                })}
              </div>
              <table className="pipeline-table">
                <tbody>
                  {CANDIDATE_STATUSES.map((status) => {
                    const count = data.candidate_status_counts[status] ?? 0;
                    return (
                      <tr key={status} className={count === 0 ? 'pipeline-zero' : undefined}>
                        <td>
                          <StatusBadge status={status} />
                        </td>
                        <td className="text-right num">{count}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          )}
        </section>

        <section className="card">
          <div className="card-head">
            <h2>优先任务</h2>
            <Link to="/follow-ups" className="small">
              全部跟进 →
            </Link>
          </div>
          {pendingShown.length === 0 ? (
            <EmptyState message="没有待跟进的任务" />
          ) : (
            <ul className="plain">
              {pendingShown.map((task) => (
                <li key={task.id}>
                  <Link to="/follow-ups">{task.candidate_name ?? '候选人'}</Link>{' '}
                  <StatusBadge status={task.status} />{' '}
                  <span className="muted small">
                    {task.recommended_at ? (
                      <>
                        建议 <LocalTime value={task.recommended_at} />
                      </>
                    ) : (
                      task.objective ?? '未设定目标'
                    )}
                  </span>
                  {task.block_reason && (
                    <div className="warning-box compact">阻止原因：{task.block_reason}</div>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="muted small mt-10 mb-0">
            此处只统计待处理、可跟进、草稿中与待审核的任务；被策略阻止（Blocked）的任务不在其中，
            请到 Follow-ups 查看阻止原因。
          </p>
        </section>
      </div>

      <MonthCalendar calendar={data.calendar ?? null} />

      <div className="card">
        <div className="card-head">
          <h2>近期沟通</h2>
        </div>
        {data.recent_messages.length === 0 ? (
          <EmptyState message="还没有沟通记录" />
        ) : (
          <table>
            <thead>
              <tr>
                <th>发送方</th>
                <th>内容</th>
                <th>时间</th>
              </tr>
            </thead>
            <tbody>
              {data.recent_messages.map((message) => (
                <tr key={message.id}>
                  <td>
                    <StatusBadge status={message.sender_type ?? 'Unknown'} />
                  </td>
                  <td>{message.content.slice(0, 120)}</td>
                  <td className="muted small">
                    <LocalTime value={message.message_time ?? message.created_at} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
