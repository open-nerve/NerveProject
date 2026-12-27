/** Browser-only compatibility fixture. It mounts production controls, never a product route. */
import React, { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { initPromise, setLanguage } from "@nerve/i18n";
import { COLLECTION_OPERATOR, EQUALITY_OPERATOR, FILTER_FIELD_TYPE, FILTER_NODE_TYPE } from "@nerve/types";
import type { IFilterOption, TMultiSelectFilterFieldConfig } from "@nerve/types";
import { MultiSelectFilterValueInput } from "../../core/components/rich-filters/filter-value-input/select/multi";

const language = new URLSearchParams(window.location.search).get("language") === "zh-CN" ? "zh-CN" : "en";

function Fixture() {
  const [value, setValue] = useState<string | string[]>([]);
  const config = useMemo((): TMultiSelectFilterFieldConfig<string> => {
    const getOptions = async (): Promise<IFilterOption<string>[]> => {
      const response = await fetch("/options");
      if (!response.ok) throw new Error("Directory unavailable");
      // The fixture endpoint supplies a known typed directory; the real component owns loading and failure.
      await response.text();
      return [{ id: "ready", value: "ready", label: language === "en" ? "Ready" : "已就绪" }];
    };
    return { type: FILTER_FIELD_TYPE.MULTI_SELECT, getOptions, singleValueOperator: EQUALITY_OPERATOR.EXACT };
  }, []);
  const condition = {
    id: "browser-condition",
    type: FILTER_NODE_TYPE.CONDITION,
    property: "label_id",
    operator: COLLECTION_OPERATOR.IN,
    value,
  };
  return (
    <main className="p-16">
      <h1>Production multi select</h1>
      <section aria-label="Value control" className="mt-8 inline-flex h-8 border">
        <MultiSelectFilterValueInput config={config} condition={condition} onChange={setValue} />
      </section>
      <output aria-label="Selected value">{JSON.stringify(value)}</output>
      <button type="button">After control</button>
    </main>
  );
}

await initPromise;
await setLanguage(language);
createRoot(document.getElementById("root")!).render(<Fixture />);
