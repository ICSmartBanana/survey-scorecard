"use client";
import { ConnectorForm } from "@/components/connector-form";
import { createConnector } from "./actions";

export function NewConnectorForm() {
  return <ConnectorForm create={createConnector} />;
}
