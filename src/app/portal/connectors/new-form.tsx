"use client";
import { ConnectorForm } from "@/components/connector-form";
import { createVendorConnector } from "./actions";

export function NewVendorConnectorForm() {
  return <ConnectorForm create={createVendorConnector} namePlaceholder="e.g. Our ERP, SAP S/4HANA, Odoo" />;
}
