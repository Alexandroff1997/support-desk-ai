export function MessageComposer() {
  return (
    <div className="message-composer grid gap-1 border-t border-border px-3 pt-3 sm:px-5">
      <textarea
        aria-label="Сообщение"
        aria-describedby="composer-note"
        rows={2}
        maxLength={4000}
        placeholder="Введите сообщение"
        className="min-h-11 w-full resize-none rounded-lg border border-control-border bg-surface px-3 py-2 text-foreground placeholder:text-muted"
      />
      <p id="composer-note" className="text-xs text-muted">Демо · сообщения не отправляются</p>
    </div>
  );
}
