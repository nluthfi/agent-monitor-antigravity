import React from 'react';
import type { StepStatus, TaskStep } from '../../shared/types';

interface TaskProgressProps {
  tasks: TaskStep[];
}

const STATUS_LABEL: Record<StepStatus, string> = {
  pending: 'Pending',
  in_progress: 'In Progress',
  done: 'Done',
  skipped: 'Skipped',
  failed: 'Failed',
};

const STATUS_BADGE: Record<StepStatus, string> = {
  pending: 'badge-neutral',
  in_progress: 'badge-blue',
  done: 'badge-normal',
  skipped: 'badge-neutral',
  failed: 'badge-critical',
};

const STATUS_GLYPH: Record<StepStatus, string> = {
  pending: '',
  in_progress: '•',
  done: '✓',
  skipped: '–',
  failed: '!',
};

export const TaskProgress: React.FC<TaskProgressProps> = ({ tasks }) => {
  const total = tasks.length;
  const done = tasks.filter((t) => t.status === 'done').length;
  const active = tasks.filter((t) => t.status === 'in_progress').length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  return (
    <section className="panel">
      <div className="panel-header">
        <h2 className="panel-title">Task Progress</h2>
        <span className="panel-meta">
          {done}/{total} steps completed
        </span>
      </div>

      <div className="fill-row">
        <span className="fill-pct">{pct}%</span>
        {active > 0 && <span className="badge badge-blue">{active} Active</span>}
      </div>

      <div className="progress-track">
        <div className="progress-fill normal" style={{ width: `${pct}%` }} />
      </div>

      {total === 0 ? (
        <div className="empty-state">No task steps reported in this session yet.</div>
      ) : (
        <div className="task-list">
          {tasks.map((task, idx) => (
            <div key={`${idx}-${task.title}`} className={`task-row ${task.status}`}>
              <div className="task-left">
                <span className={`task-icon ${task.status}`}>{STATUS_GLYPH[task.status]}</span>
                <span className="task-title" title={task.title}>
                  {task.title}
                </span>
              </div>
              <span className={`badge ${STATUS_BADGE[task.status]}`}>
                {STATUS_LABEL[task.status]}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
