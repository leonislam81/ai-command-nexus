import { useEffect, useRef, type ReactNode, type CSSProperties } from "react";
import { Search, X, ArrowUpRight } from "lucide-react";
import { platform, type Profile } from "./preview";
export function Mark({ id }: { id: string }) {
  return (
    <span
      className={
        "mark " + (id === "openai" ? "gpt" : id === "claude-color" ? "cl" : "")
      }
    >
      <img src={"/v2/" + id + ".svg"} alt="" />
    </span>
  );
}
export function SearchBox({
  label,
  value,
  set,
}: {
  label: string;
  value: string;
  set: (s: string) => void;
}) {
  return (
    <div className="search">
      <Search />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </div>
  );
}
export function Sheet({
  title,
  close,
  children,
  large = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  large?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    d.querySelector("input")?.focus();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={"sheet " + (large ? "large" : "")}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="row">
        <h2>{title}</h2>
        <span className="sp" />
        <button aria-label="Close" className="icon" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Quick({
  a,
  i,
  name,
  open,
}: {
  a: Profile;
  i: number;
  name: string;
  open: () => void;
}) {
  return (
    <button
      className="pinned"
      onClick={open}
      style={
        { "--tone": ["#4fdfaf", "#f79d65", "#96a6ff"][i % 3] } as CSSProperties
      }
    >
      <svg
        aria-hidden
        className="art"
        viewBox="0 0 260 160"
        preserveAspectRatio="none"
        fill="none"
        stroke="currentColor"
      >
        {Array.from({ length: 33 }, (_, j) => (
          <path
            key={j}
            opacity={0.16 + j * 0.012}
            strokeWidth=".75"
            d={`M ${5 + j * 2} 185 C ${120 + j * 4} ${160 - j * 4 - i * 5} ${138 + j * 2} ${i === 1 ? 220 - j * 5 : 30 + j * 6} 285 ${i === 2 ? 110 - j * 4 : 5 + j * 3}`}
          />
        ))}
      </svg>
      <div className="row">
        <Mark id={a.providerId} />
        {platform(a.providerId).label}
        <span className="sp" />
        <span
          className="dot"
          style={{
            color: a.status !== "expired" ? "var(--mint)" : "var(--warn)",
          }}
        />
      </div>
      <h3 className="truncate">{name}</h3>
      <p>{a.tag}</p>
      <span className="go">
        <ArrowUpRight />
      </span>
    </button>
  );
}
