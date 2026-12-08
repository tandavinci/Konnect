import React from 'react';

export default function EmptyState({ title, help, action }: { title: string; help?: string; action?: React.ReactNode }) {
  return (
    <div style={{ padding: '48px 0', maxWidth: '460px' }}>
      <h3 style={{ marginBottom: '6px' }}>{title}</h3>
      {help && <p className="muted" style={{ marginBottom: action ? '16px' : 0 }}>{help}</p>}
      {action}
    </div>
  );
}
