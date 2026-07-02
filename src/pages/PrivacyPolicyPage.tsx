import { ChevronLeft } from "lucide-react";
import { useNavigate } from "react-router-dom";

const CONTENT = `隐私政策

更新日期：2026年7月1日
生效日期：2026年7月1日

穿什么呀·穿搭日记（以下简称"我们"）深知个人信息对您的重要性，我们将按照法律法规的规定，保护您的个人信息安全。

一、我们收集的信息
1. 账号信息：当您注册账号时，我们会收集您的手机号码，用于创建账号和登录验证。
2. 穿搭数据：您在App中保存的穿搭记录、单品信息、场景标签、身材信息等，用于为您提供穿搭推荐和数据统计服务。
3. 设备信息：我们会收集设备型号、操作系统版本等基础信息，用于优化App的兼容性和体验。

二、信息的使用
我们收集的信息仅用于以下目的：
1. 为您提供天气推荐穿搭、穿搭记录、数据看板等核心功能。
2. 将您的穿搭数据同步到云端，方便您跨设备使用。
3. 改进和优化我们的产品体验。

三、信息的存储
1. 您的穿搭数据默认存储在您的手机本地。
2. 当您登录账号后，数据会同步存储到我们的云端服务器（Supabase），以便您换手机时恢复数据。
3. 我们采用加密传输技术保护您的数据安全。

四、信息的共享
我们不会将您的个人信息出售或共享给任何第三方，除非：
1. 获得您的明确同意。
2. 法律法规要求披露。

五、您的权利
1. 您可以在"个人中心-账号设置"中查看和编辑您的个人信息。
2. 您可以选择退出登录，之后新数据将仅保存在手机本地。
3. 您可以联系我们来注销账号和删除所有数据。

六、联系我们
如有任何问题或建议，请通过以下方式联系：
邮箱：what2wear@163.com

感谢您信任并使用穿什么呀·穿搭日记。`;

export default function PrivacyPolicyPage() {
  const navigate = useNavigate();

  return (
    <div className="min-h-[75vh] bg-white flex flex-col">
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
      <div className="flex-1 px-5 py-4 overflow-auto">
        <div className="text-sm text-[#333] leading-[1.8] whitespace-pre-line">
          {CONTENT}
        </div>
      </div>
    </div>
  );
}
