// One cell of the dashboard ledger strip. `unit` is shown smaller after the value.
export default function StatCard(props: { label: string; value: string; unit?: string; hint?: string; highlight?: boolean }) {
  return (
    <div className={props.highlight ? "stat stat-hi" : "stat"}>
      <div className="stat-label">{props.label}</div>
      <div className="stat-value">{props.value}{props.unit && <small>{props.unit}</small>}</div>
      {props.hint && <div className="stat-hint">{props.hint}</div>}
    </div>
  );
}
