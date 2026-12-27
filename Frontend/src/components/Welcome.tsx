import Icon, { IconName } from "./Icon";

const PROMPTS: { icon: IconName; label: string; prompt: string }[] = [
  { icon: "globe", label: "Search latest web info", prompt: "Search the web for latest AI agent news." },
  { icon: "file", label: "Summarize uploaded document", prompt: "Summarize the document I uploaded." },
  { icon: "bookmark", label: "Save something to memory", prompt: "Remember that my channel name is dswithbappy." },
  { icon: "calculator", label: "Use calculator tool", prompt: "Calculate 125 * 48 / 6" },
];

export default function Welcome({ onPrompt }: { onPrompt: (text: string) => void }) {
  return (
    <div className="welcome">
      <div className="welcome-mark">
        <Icon name="spark" size={28} />
      </div>
      <h1>How can I help you today?</h1>
      <p>Ask questions, upload documents, use tools, search the web, and chat with memory.</p>

      <div className="cards">
        {PROMPTS.map(({ icon, label, prompt }) => (
          <button key={label} className="card" onClick={() => onPrompt(prompt)}>
            <Icon name={icon} size={20} />
            <span className="card-title">{label}</span>
            <span className="card-prompt">{prompt}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
