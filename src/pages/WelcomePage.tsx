import { useNavigate } from "react-router-dom";
import { Phone } from "lucide-react";

export default function WelcomePage() {
  const navigate = useNavigate();

  return (
    <div className="min-h-[75vh] px-6 bg-[#F7F7F7] flex flex-col items-center justify-center gap-6">
      {/* Logo */}
      <div className="w-20 h-20 rounded-2xl overflow-hidden shadow-lg mb-2">
        <img src="/logo.png" alt="穿什么呀" className="w-full h-full object-cover object-center" />
      </div>
      <h1 className="text-xl font-semibold text-foreground">穿什么呀</h1>
      <p className="text-sm text-muted-foreground -mt-2">根据天气推荐穿搭</p>

      <div className="w-full max-w-sm space-y-3 pt-12">
        <button
          onClick={() => navigate("/login")}
          className="w-full h-12 rounded-xl bg-primary text-white text-sm font-medium flex items-center justify-center gap-2 shadow-sm hover:bg-primary/90 transition-colors"
        >
          <Phone size={18} />
          手机号登录
        </button>
        <button
          onClick={() => navigate("/profile")}
          className="w-full h-12 rounded-xl bg-white text-primary text-sm font-medium border border-primary flex items-center justify-center hover:bg-primary/5 transition-colors"
        >
          先随便看看
        </button>
      </div>
    </div>
  );
}
