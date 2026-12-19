import Link from "next/link";

export function Logo() {
  return (
    <Link
      href="/"
      className="
        text-2xl font-bold tracking-widest
        text-white
      "
    >
      Exo
      <span className="text-purple-500">
        Quest
      </span>
    </Link>
  );
}
