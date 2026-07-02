import { ChevronLeft } from "lucide-react";
import { useNavigate } from "react-router-dom";

const CONTENT = `用户协议

更新日期：2026年7月1日
生效日期：2026年7月1日

欢迎使用穿什么呀·穿搭日记！请仔细阅读以下条款。

一、服务说明
穿什么呀·穿搭日记是一款根据天气推荐穿搭、记录每日搭配的移动应用程序。我们为您提供穿搭灵感、搭配记录和数据统计服务。

二、账号注册与使用
1. 您需要通过手机号码注册账号。请确保提供的手机号码真实有效。
2. 您应对自己账号下的所有操作负责。
3. 请勿将账号借给他人使用，如发现异常登录请及时联系我们。

三、用户行为规范
您在使用过程中承诺：
1. 不发布违法、违规或侵犯他人权益的内容。
2. 不利用App进行任何恶意攻击、数据爬取等行为。
3. 如使用灵感分享功能（未来开放），发布内容需符合公序良俗。

四、知识产权
1. 穿什么呀·穿搭日记的App图标、界面设计、代码等知识产权归我们所有。
2. 您在使用过程中产生的个人穿搭数据归您自己所有。

五、免责声明
1. 天气数据来自第三方公开接口，仅供参考，不构成任何专业气象建议。
2. 穿搭推荐为算法自动生成，仅供搭配参考。
3. 因不可抗力、网络故障等原因导致的服务中断，我们不承担责任。

六、服务变更与终止
1. 我们有权根据产品发展调整功能和服务内容。
2. 如您违反本协议，我们有权暂停或终止您的账号使用权限。

七、联系方式
如有任何疑问，请通过以下方式联系：
邮箱：what2wear@163.com`;

export default function TermsPage() {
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
        <h1 className="flex-1 text-center text-base font-semibold text-foreground -ml-8 pointer-events-none">用户协议</h1>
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
