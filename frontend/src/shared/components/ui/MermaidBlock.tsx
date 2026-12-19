"use client";

import React, { useId, useState, useEffect } from "react";

export default function MermaidBlock({ chart }: { chart: string }) {
  const [svg, setSvg] = useState<string>("");
  const containerId = `mermaid-${useId()}`;

  useEffect(() => {
    let isMounted = true;
    import("mermaid").then(({ default: mermaid }) => {
      if (!isMounted) return;
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: "dark",
        fontFamily: "var(--font-mono)",
      });
      mermaid.render(containerId, chart).then((result) => {
        if (isMounted) setSvg(result.svg);
      }).catch(console.error);
    }).catch(console.error);

    return () => {
      isMounted = false;
    };
  }, [chart, containerId]);

  return (
    <div className="my-6 p-6 rounded-xl border border-white/10 bg-[#0d1117] flex justify-center overflow-x-auto">
      {svg ? <div dangerouslySetInnerHTML={{ __html: svg }} /> : <div className="animate-pulse h-32 bg-white/5 rounded-lg w-full" />}
    </div>
  );
}
