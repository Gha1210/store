export default function StatCard(props: { label: string; value: string; hint?: string; highlight?: boolean }) {
  return (
    <div className={props.highlight ? "card stat stat-hi" : "card stat"}>
      <div className="stat-label">{props.label}</div>
      <div className="stat-value">{props.value}</div>
      {props.hint && <div className="stat-hint">{props.hint}</div>}
    </div>
  );
}
