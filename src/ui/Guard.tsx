/* If something on screen breaks, show a way out instead of a blank page. */
import { Component } from "react";

interface Props { children: any; resetKey: string; title: string; detail: string; actions: { label: string; run: () => void; primary?: boolean }[] }
interface State { error: Error | null; key: string }

export class Guard extends Component<Props, State> {
  state: State = { error: null, key: "" };
  static getDerivedStateFromError(error: Error) { return { error }; }
  static getDerivedStateFromProps(p: Props, s: State) { return p.resetKey !== s.key ? { error: null, key: p.resetKey } : null; }
  componentDidCatch(error: Error) { try { console.error("MyStudyPath:", error); } catch { /* ignore */ } }
  render() {
    if (!this.state.error) return this.props.children;
    const p = this.props;
    return (
      <div className="stack guard" role="alert">
        <div className="banner"><b>{p.title}</b> {p.detail}</div>
        <div className="row">{p.actions.map((a) => <button key={a.label} className={a.primary ? "btn primary" : "btn"} onClick={a.run}>{a.label}</button>)}</div>
        <details><summary className="linkbtn">Technical details</summary><pre className="meta">{String(this.state.error && (this.state.error.stack || this.state.error.message))}</pre></details>
      </div>
    );
  }
}
