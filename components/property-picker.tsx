"use client";

import type { PropertyScope } from "@/lib/domain";
import type { Workspace } from "@/lib/workspace";
import { readDate } from "./ui";

export function scopeValue(scope?: PropertyScope | null) {
  return scope ? scope.kind + ":" + scope.id : "";
}

export function parseScope(value: string): PropertyScope | null {
  const [kind,id] = value.split(":");
  return id && (kind === "listing" || kind === "open-house") ? {kind,id} : null;
}

type Props = { data: Workspace; value?: string; defaultValue?: string; onChange?: (value: string) => void };
export function PropertyPicker({ data, value, defaultValue, onChange }: Props) {
  return <label>Listing or open house<select name="property" value={value} defaultValue={defaultValue}
    onChange={onChange ? (event) => onChange(event.target.value) : undefined}>
    <option value="">Any property</option>
    <optgroup label="Listings">{data.listings.map((item) => <option key={item.id} value={"listing:" + item.id}>{item.address}</option>)}</optgroup>
    <optgroup label="Open houses">{data.openHouses.map((event) => <option key={event.id} value={"open-house:" + event.id}>
      {data.listings.find((item) => item.id === event.listing_id)?.address} · {readDate(event.starts_at,data.settings.timezone,true)}
    </option>)}</optgroup>
  </select></label>;
}
