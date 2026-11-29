"use client";

import { newRef } from "@tornika/protocol";
import { Component, type ReactNode } from "react";
import { reportBrowserError } from "@/lib/monitoring";
import { reportTelemetry } from "@/lib/telemetry";
import { ErrorScreen } from "./error-screen";

interface Props {
  /** The screen's name, reported with the reference (never the error message). */
  screen: string;
  onHome: () => void;
  children: ReactNode;
}

/**
 * Wraps one screen: a render error shows the friendly error screen with a fresh reference
 * ID, and the same reference is posted to telemetry, so a player's report matches a log
 * line. Try again renders the screen anew.
 */
export class ScreenErrorBoundary extends Component<Props, { reference: string | null }> {
  override state: { reference: string | null } = { reference: null };

  static getDerivedStateFromError(): { reference: string } {
    return { reference: newRef((bytes) => crypto.getRandomValues(bytes)) };
  }

  override componentDidCatch(error: unknown): void {
    const { reference } = this.state;
    if (reference === null) return;
    const name =
      error instanceof Error && /^[A-Za-z]{1,40}$/.test(error.name) ? error.name : "Error";
    reportBrowserError(error, { ref: reference, screen: this.props.screen });
    reportTelemetry({ kind: "error", ref: reference, screen: this.props.screen, name });
  }

  override render(): ReactNode {
    const { reference } = this.state;
    if (reference === null) return this.props.children;
    return (
      <ErrorScreen
        reference={reference}
        onRetry={() => {
          this.setState({ reference: null });
        }}
        onHome={this.props.onHome}
      />
    );
  }
}
