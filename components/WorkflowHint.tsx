export function WorkflowHint({
  title,
  detail,
}: {
  title: string;
  detail: string;
}) {
  return (
    <div className="workflow-hint">
      <strong>{title}</strong>
      <p>{detail}</p>
    </div>
  );
}
