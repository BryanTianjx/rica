import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { Topbar } from './Topbar';
import { backend } from '../../services/backend';
import type { Candidate, Position } from '../../types';

function makeCandidate(id: string, name: string): Candidate {
  return {
    id,
    name,
    source: 'manual',
    position_id: null,
    experience_summary: null,
    skill_summary: null,
    expected_salary: null,
    expected_location: null,
    job_intention: null,
    notes: null,
    status: 'New',
    archived: false,
    created_at: '2026-11-30T00:00:00Z',
    updated_at: '2026-11-30T00:00:00Z',
    position_name: null,
    message_count: 0,
    active_follow_up_count: 0,
  };
}

function makePosition(id: string, name: string): Position {
  return {
    id,
    name,
    description: null,
    location: null,
    skill_requirements: null,
    experience_requirements: null,
    education_requirements: null,
    salary_min: null,
    salary_max: null,
    notes: null,
    status: 'Open',
    archived: false,
    created_at: '2026-11-30T00:00:00Z',
    updated_at: '2026-11-30T00:00:00Z',
    candidate_count: 0,
  };
}

function makePage<T>(items: T[]) {
  return { items, total: items.length, offset: 0, limit: items.length || 1, has_more: false };
}

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname + location.search}</div>;
}

function renderTopbar() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Topbar theme="light" onToggleTheme={() => {}} panelOpen onTogglePanel={() => {}} />
      <LocationProbe />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.spyOn(backend.candidates, 'list').mockResolvedValue(makePage([makeCandidate('c1', '张三')]));
  vi.spyOn(backend.positions, 'list').mockResolvedValue(makePage([makePosition('p1', '前端工程师')]));
});

describe('Topbar — 全局搜索', () => {
  it('防抖后并发搜索候选人与岗位，结果带类型标识', async () => {
    const user = userEvent.setup();
    renderTopbar();
    await user.type(screen.getByRole('searchbox'), '张');
    await waitFor(
      () => {
        expect(backend.candidates.list).toHaveBeenCalledWith({ search: '张', limit: 8 });
        expect(backend.positions.list).toHaveBeenCalledWith({ search: '张', limit: 8 });
      },
      { timeout: 1500 },
    );
    expect(await screen.findByText('张三')).toBeInTheDocument();
    expect(screen.getByText('候选人')).toBeInTheDocument();
    expect(screen.getByText('前端工程师')).toBeInTheDocument();
    expect(screen.getByText('岗位')).toBeInTheDocument();
  });

  it('点击候选人结果跳转详情页', async () => {
    const user = userEvent.setup();
    renderTopbar();
    await user.type(screen.getByRole('searchbox'), '张三');
    await user.click(await screen.findByText('张三'));
    expect(await screen.findByTestId('location')).toHaveTextContent('/candidates/c1');
  });

  it('点击岗位结果携带 ?search= 跳转列表页', async () => {
    const user = userEvent.setup();
    renderTopbar();
    await user.type(screen.getByRole('searchbox'), '前端');
    await user.click(await screen.findByText('前端工程师'));
    expect(await screen.findByTestId('location')).toHaveTextContent('/positions?search=');
  });

  it('Ctrl+Shift+F 聚焦搜索框', async () => {
    const user = userEvent.setup();
    renderTopbar();
    expect(screen.getByRole('searchbox')).not.toHaveFocus();
    await user.keyboard('{Control>}{Shift>}f{/Shift}{/Control}');
    expect(screen.getByRole('searchbox')).toHaveFocus();
  });

  it('空查询不出结果下拉', () => {
    renderTopbar();
    expect(screen.queryByRole('listbox', { name: '搜索结果' })).not.toBeInTheDocument();
    expect(backend.candidates.list).not.toHaveBeenCalled();
  });
});
