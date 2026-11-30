/**
 * R2.0 Phase 4 (IMPL-ICA-UIR2-PHASE4-R1.0) — AI cost & budget panel.
 * Consumes the pre-existing backend endpoints GET /ai/usage and
 * GET|PATCH /ai/budget (routes.rs; frontend wrappers were deferred until this
 * management surface existed — see endpoints.ts history). Budget PATCH is
 * admin-only; a member's 403 renders honestly instead of being hidden.
 */
import { useState } from 'react';
import { useAsync, useMutation } from '../../hooks/useAsync';
import { backend } from '../../services/backend';
import { Badge, ErrorBox, Loading } from '../ui';
import type { AiBudget } from '../../types';

export function AiCostPanel() {
  const data = useAsync(() =>
    Promise.all([backend.ai.getUsage(), backend.ai.getBudget()]),
  []);
  const [editing, setEditing] = useState(false);

  if (data.loading) return <Loading />;
  if (data.error) return <ErrorBox message={data.error} />;
  if (!data.data) return null;
  const [usage, budget] = data.data;

  return (
    <>
      <div className="kv">
        <div>
          <span className="k">今日请求</span>
          <span className="v num">{usage.today.request_count}</span>
        </div>
        <div>
          <span className="k">今日 tokens</span>
          <span className="v num">
            {usage.today.total_prompt_tokens} + {usage.today.total_completion_tokens}
          </span>
        </div>
        <div>
          <span className="k">今日花费</span>
          <span className="v num">{usage.today.total_cost_cents} 分</span>
        </div>
        <div>
          <span className="k">预算状态</span>
          <span className="v">
            <BudgetBadge status={budget.status} />
          </span>
        </div>
      </div>

      <div className="usage-meter-block mt-8">
        <div className="muted small mb-4">
          预算利用 {usage.today.budget_utilization}%（日预算 {budget.daily_budget_cents} 分，0 表示不限）
        </div>
        <div
          className="usage-meter"
          role="progressbar"
          aria-valuenow={usage.today.budget_utilization}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="今日预算利用率"
        >
          <div
            className={
              usage.today.budget_utilization >= 100
                ? 'usage-meter-fill exceeded'
                : usage.today.budget_utilization >= (budget.warning_threshold ?? 90)
                  ? 'usage-meter-fill warning'
                  : 'usage-meter-fill ok'
            }
            style={{ width: `${Math.min(usage.today.budget_utilization, 100)}%` }}
          />
        </div>
        {usage.today.tier_downgrade_active && (
          <div className="warning-box compact mt-8">预算告警：质量档位已自动降级。</div>
        )}
      </div>

      <h3>近 7 天</h3>
      {usage.history.length === 0 ? (
        <p className="muted small">暂无历史数据。</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>日期</th>
              <th>花费（分）</th>
              <th>请求</th>
            </tr>
          </thead>
          <tbody>
            {usage.history.slice(0, 7).map((day) => (
              <tr key={day.date}>
                <td className="muted small num">{day.date}</td>
                <td className="num">{day.total_cost_cents}</td>
                <td className="num">{day.request_count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h3>按模型累计</h3>
      {usage.by_model_all_time.length === 0 ? (
        <p className="muted small">暂无按模型统计。</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>模型</th>
              <th>花费（分）</th>
              <th>请求</th>
            </tr>
          </thead>
          <tbody>
            {usage.by_model_all_time.map((row) => (
              <tr key={row.model_id}>
                <td className="small">{row.model_id}</td>
                <td className="num">{row.total_cost_cents}</td>
                <td className="num">{row.total_requests}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h3>预算设置</h3>
      {!editing ? (
        <div className="actions">
          <button type="button" onClick={() => setEditing(true)}>
            调整预算
          </button>
        </div>
      ) : (
        <BudgetEditor
          budget={budget}
          onDone={() => {
            setEditing(false);
            data.reload();
          }}
        />
      )}
    </>
  );
}

function BudgetBadge({ status }: { status: AiBudget['status'] }) {
  // Static literal branches (C1 gate); AiBudget.status is a local union, not
  // part of the C3-audited status vocabulary.
  return (
    <Badge tone={status === 'ok' ? 'ok' : status === 'warning' ? 'warn' : 'bad'}>
      {status === 'ok' ? '正常' : status === 'warning' ? '接近上限' : '已超限'}
    </Badge>
  );
}

function BudgetEditor({ budget, onDone }: { budget: AiBudget; onDone: () => void }) {
  const [dailyCents, setDailyCents] = useState(String(budget.daily_budget_cents));
  const [threshold, setThreshold] = useState(String(budget.warning_threshold));
  const save = useMutation(async () => {
    const updated = await backend.ai.updateBudget({
      daily_budget_cents: Number(dailyCents) || 0,
      warning_threshold: Number(threshold) || 90,
    });
    return updated;
  });

  return (
    <div className="form-row two mt-8">
      <div>
        <label htmlFor="budget-daily">日预算（分，0 = 不限）</label>
        <input
          id="budget-daily"
          type="number"
          min={0}
          value={dailyCents}
          onChange={(event) => setDailyCents(event.target.value)}
        />
      </div>
      <div>
        <label htmlFor="budget-threshold">告警阈值（%）</label>
        <input
          id="budget-threshold"
          type="number"
          min={1}
          max={100}
          value={threshold}
          onChange={(event) => setThreshold(event.target.value)}
        />
      </div>
      <div className="actions">
        <button
          type="button"
          className="primary"
          disabled={save.loading}
          onClick={() => void save.run().then(onDone).catch(() => {})}
        >
          {save.loading ? '保存中…' : '保存预算'}
        </button>
        <button type="button" onClick={onDone}>
          取消
        </button>
      </div>
      {save.error && <ErrorBox message={save.error} />}
    </div>
  );
}
