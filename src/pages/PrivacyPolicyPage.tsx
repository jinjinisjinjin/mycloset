import { ChevronLeft } from "lucide-react";
import { useNavigate } from "react-router-dom";

import CONTENT from "@/content/privacy-policy.txt?raw";

export default function PrivacyPolicyPage() {
  const navigate = useNavigate();

  return (
    <div className="app-page app-bottom-space bg-white flex flex-col">
      {/* Top bar */}
      <div className="sticky top-0 bg-white z-10 flex items-center px-4 pt-4 pb-2 border-b border-[#F0F0F0]">
        <button
          onClick={() => navigate(-1)}
          className="w-8 h-8 rounded-full bg-[#F7F7F7] flex items-center justify-center text-muted-foreground shadow-sm hover:bg-neutral-100 transition-colors relative z-10"
        >
          <ChevronLeft size={18} />
        </button>
        <h1 className="flex-1 text-center text-base font-semibold text-foreground -ml-8 pointer-events-none">隐私政策</h1>
      </div>

      {/* Content */}
      <div className="flex-1 px-5 py-4">
        <div className="text-sm text-[#333] leading-[1.8] whitespace-pre-line">
          {CONTENT}
        </div>
      </div>
    </div>
  );
}
