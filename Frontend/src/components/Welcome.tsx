const PROMPTS = [
  { label: "Search latest web info", prompt: "Search the web for latest AI agent news." },
  { label: "Summarize uploaded document", prompt: "Summarize the document I uploaded." },
  { label: "Save something to memory", prompt: "Remember that my channel name is dswithbappy." },
  { label: "Use calculator tool", prompt: "Calculate 125 * 48 / 6" },
];

export default function Welcome({ onPrompt }: { onPrompt: (text: string) => void }) {
  return (
    <>
      <div className="welcome">
        <h1>How can I help you today?</h1>
        <p>Ask questions, upload documents, use tools, search the web, and chat with memory.</p>
      </div>

      <div className="cards">
        {PROMPTS.map(({ label, prompt }) => (
          <button key={label} className="card" onClick={() => onPrompt(prompt)}>
            {label}
          </button>
        ))}
      </div>
    </>
  );
}
