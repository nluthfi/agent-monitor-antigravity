import React, { useMemo, useState } from 'react';
import type { FileAction, TrackedFile } from '../../shared/types';

interface FilesArtifactsProps {
  files: TrackedFile[];
  onOpenFile: (filePath: string) => void;
}

function formatBytes(bytes: number | null): string {
  if (bytes === null || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const FilesArtifacts: React.FC<FilesArtifactsProps> = ({ files, onOpenFile }) => {
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'file' | 'artifact'>('all');
  const [actionFilter, setActionFilter] = useState<'all' | FileAction>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return files.filter((f) => {
      if (kindFilter !== 'all' && f.kind !== kindFilter) return false;
      if (actionFilter !== 'all' && !f.actions.includes(actionFilter)) return false;
      if (q && !f.name.toLowerCase().includes(q) && !f.path.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [files, query, kindFilter, actionFilter]);

  return (
    <section className="panel">
      <div className="panel-header">
        <h2 className="panel-title">Files &amp; Artifacts</h2>
        <span className="panel-meta">{files.length} tracked file(s)</span>
      </div>

      <input
        type="text"
        className="search-input"
        placeholder="Filter by name or path..."
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      <div className="filter-row">
        <div className="pill-group">
          {(['all', 'file', 'artifact'] as const).map((k) => (
            <button
              key={k}
              type="button"
              className={`pill-btn ${kindFilter === k ? 'active' : ''}`}
              onClick={() => setKindFilter(k)}
            >
              {k === 'all' ? 'All' : k === 'file' ? 'Files' : 'Artifacts'}
            </button>
          ))}
        </div>

        <select
          className="action-select"
          aria-label="Filter by action"
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value as 'all' | FileAction)}
        >
          <option value="all">All actions</option>
          <option value="Read">Read</option>
          <option value="Write">Write</option>
          <option value="Edit">Edit</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">No matching files or artifacts.</div>
      ) : (
        <div className="file-list">
          {filtered.map((f) => (
            <button
              key={f.path}
              type="button"
              className="file-card"
              onClick={() => onOpenFile(f.path)}
              title={`Open ${f.path} in side pane`}
            >
              <span className="file-name">{f.name}</span>
              <span className="file-path">{f.path}</span>
              <div className="file-footer">
                <div className="file-badges">
                  <span className="badge badge-neutral">
                    {f.kind === 'artifact' ? 'Artifact' : 'File'}
                  </span>
                  {f.actions.map((act) => (
                    <span key={act} className="badge badge-neutral">
                      {act}
                    </span>
                  ))}
                </div>
                <span className="file-size">{formatBytes(f.sizeBytes)}</span>
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );
};
