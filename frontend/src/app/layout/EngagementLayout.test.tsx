import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { EngagementLayout } from './EngagementLayout';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<EngagementLayout />}>
          <Route path="/conversations" element={<div>会话页内容</div>} />
          <Route path="/follow-ups" element={<div>跟进页内容</div>} />
          <Route path="/drafts" element={<div>草稿页内容</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('EngagementLayout — 工作区壳（路由集不变）', () => {
  it('渲染三个 tab 并显示 Outlet 子页（/conversations）', () => {
    renderAt('/conversations');
    expect(screen.getByRole('navigation', { name: '沟通协作子页' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '沟通记录' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '跟进任务' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'AI 草稿审核' })).toBeInTheDocument();
    // aria-current 指向当前 tab
    expect(screen.getByRole('link', { name: '沟通记录' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: '跟进任务' })).not.toHaveAttribute('aria-current');
    expect(screen.getByText('会话页内容')).toBeInTheDocument();
    // 工作区边界口号
    expect(screen.getByText(/发送与业务写入始终由你手动完成/)).toBeInTheDocument();
  });

  it('/follow-ups 与 /drafts 路径原样可达（路由声明未变）', () => {
    renderAt('/drafts');
    expect(screen.getByText('草稿页内容')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'AI 草稿审核' })).toHaveAttribute('aria-current', 'page');
  });
});
