import { Component, type ReactNode } from "react";
import { Button, EmptyState } from "@windesign-ds/react";
import { RiErrorWarningLine } from "@remixicon/react";

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="grid min-h-dvh place-items-center p-6">
        <EmptyState icon={RiErrorWarningLine} title="Something broke on this page" description="Your auto-DMs keep running. Reload to carry on." actions={<Button onPress={() => location.reload()}>Reload</Button>} />
      </main>
    );
  }
}
