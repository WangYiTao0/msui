import { Moon, Sun } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { cn, MSUI_REACT_VERSION, type EffectiveTheme } from "@msui/react";

export interface ShowcaseSection {
  id: string;
  title: string;
  owner: string;
  description: string;
  render?: () => ReactNode;
}

/** Wave 3 展厅分区注册位：后续按组挂载各模块演示组件 */
export const SHOWCASE_SECTIONS: ShowcaseSection[] = [
  {
    id: "primitives",
    title: "基础件（Primitives）",
    owner: "Wave 2A",
    description: "按钮、输入框、徽章、卡片、分段切换、开关与表单控件演示位。",
  },
  {
    id: "components",
    title: "高阶交互件（Components）",
    owner: "Wave 2B",
    description: "Toast、命令面板、浮层、数据表格、文件拖放、日期选择、拖拽排序与数字动效演示位。",
  },
  {
    id: "runtime",
    title: "桌面运行时与模板（Runtime）",
    owner: "Wave 2C",
    description: "主题管理、BridgeClient、RunLog 增量日志区与桌面应用壳模板演示位。",
  },
];

export function App() {
  const [theme, setTheme] = useState<EffectiveTheme>("dark");

  useEffect(() => {
    if (theme === "light") {
      document.documentElement.dataset.theme = "light";
    } else {
      delete document.documentElement.dataset.theme;
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  };

  return (
    <div className="min-h-screen bg-win text-text">
      <div className="mx-auto max-w-4xl px-6 py-8">
        <header className="msui-surface-card mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl p-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-brand" />
              <h1 className="text-lg font-semibold tracking-tight text-text">
                msui React 展厅底座就绪
              </h1>
              <span className="rounded-full bg-info-bg px-2.5 py-0.5 font-mono text-xs text-info">
                v{MSUI_REACT_VERSION}
              </span>
            </div>
            <p className="text-sm text-text-dim">
              唯一色源来自 <code className="text-text">src/msui/tokens.css</code> 与{" "}
              <code className="text-text">tokens-light.css</code>，Tailwind v4 语义映射已就绪。
            </p>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="切换深浅主题"
            className={cn(
              "msui-surface-btn inline-flex cursor-pointer items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium text-text",
            )}
          >
            {theme === "dark" ? <Sun className="h-4 w-4 text-warn" /> : <Moon className="h-4 w-4 text-info" />}
            <span>{theme === "dark" ? "切到浅色" : "切到深色"}</span>
          </button>
        </header>

        <main className="grid gap-4 md:grid-cols-3">
          {SHOWCASE_SECTIONS.map((section) => (
            <section
              key={section.id}
              data-showcase-section={section.id}
              className="msui-surface-card rounded-xl p-4"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-text">{section.title}</h2>
                <span className="rounded bg-wash px-2 py-0.5 font-mono text-xs text-muted">
                  {section.owner}
                </span>
              </div>
              {section.render ? (
                section.render()
              ) : (
                <p className="text-xs leading-relaxed text-text-dim">{section.description}</p>
              )}
            </section>
          ))}
        </main>
      </div>
    </div>
  );
}
