import Icon from './Icon';

export default function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" style={{ padding: '48px 0', maxWidth: '460px' }}>
      <p style={{ display: 'flex', gap: '8px', alignItems: 'center', color: 'var(--error)', marginBottom: '12px' }}>
        <Icon name="alert" />
        <span>{message}</span>
      </p>
      {onRetry && (
        <button className="btn-secondary" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}
