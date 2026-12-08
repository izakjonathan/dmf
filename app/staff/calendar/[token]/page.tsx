export const metadata = {
  title: "Staff links are no longer active | Stagebook",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};

export default function Page() {
  return (
    <main className="workspace-shell">
      <section className="main">
        <h1>Staff links are no longer active</h1>
        <p>Ask the venue for the schedule or to record attendance.</p>
      </section>
    </main>
  );
}
