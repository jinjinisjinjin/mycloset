export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.4"
  }
  public: {
    Tables: {
      clothing_items: {
        Row: {
          category: Database["public"]["Enums"]["clothing_category"]
          color: Database["public"]["Enums"]["clothing_color"]
          created_at: string
          id: string
          image_url: string
          local_id: string | null
          material: Database["public"]["Enums"]["clothing_material"]
          name: string | null
          notes: string | null
          price: number | null
          rendered_3d_url: string | null
          season: Database["public"]["Enums"]["clothing_season"]
          style: Database["public"]["Enums"]["clothing_style"]
          sub_category: Database["public"]["Enums"]["clothing_sub_category"]
          thickness: number
        }
        Insert: {
          category: Database["public"]["Enums"]["clothing_category"]
          color?: Database["public"]["Enums"]["clothing_color"]
          created_at?: string
          id?: string
          image_url: string
          local_id?: string | null
          material?: Database["public"]["Enums"]["clothing_material"]
          name?: string | null
          notes?: string | null
          price?: number | null
          rendered_3d_url?: string | null
          season?: Database["public"]["Enums"]["clothing_season"]
          style?: Database["public"]["Enums"]["clothing_style"]
          sub_category: Database["public"]["Enums"]["clothing_sub_category"]
          thickness?: number
        }
        Update: {
          category?: Database["public"]["Enums"]["clothing_category"]
          color?: Database["public"]["Enums"]["clothing_color"]
          created_at?: string
          id?: string
          image_url?: string
          local_id?: string | null
          material?: Database["public"]["Enums"]["clothing_material"]
          name?: string | null
          notes?: string | null
          price?: number | null
          rendered_3d_url?: string | null
          season?: Database["public"]["Enums"]["clothing_season"]
          style?: Database["public"]["Enums"]["clothing_style"]
          sub_category?: Database["public"]["Enums"]["clothing_sub_category"]
          thickness?: number
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      clothing_category: "上衣" | "下装" | "外套" | "鞋" | "配饰"
      clothing_color:
        | "黑色"
        | "白色"
        | "灰色"
        | "米色"
        | "棕色"
        | "卡其色"
        | "红色"
        | "粉色"
        | "橙色"
        | "黄色"
        | "绿色"
        | "蓝色"
        | "紫色"
        | "藏青色"
        | "酒红色"
        | "军绿色"
        | "驼色"
        | "花色"
        | "条纹"
        | "格纹"
      clothing_material:
        | "棉"
        | "牛仔"
        | "针织"
        | "羽绒"
        | "西装料"
        | "雪纺"
        | "丝绸"
        | "皮革"
        | "麻"
        | "涤纶"
        | "羊毛"
        | "灯芯绒"
        | "尼龙"
      clothing_season: "春夏" | "秋冬" | "四季皆宜"
      clothing_style:
        | "休闲"
        | "通勤"
        | "运动"
        | "极简"
        | "甜酷"
        | "韩系"
        | "日系"
        | "街头"
        | "复古"
        | "优雅"
      clothing_sub_category:
        | "T恤"
        | "衬衫"
        | "背心"
        | "毛衣"
        | "卫衣"
        | "针织衫"
        | "打底衫"
        | "马甲"
        | "Polo衫"
        | "牛仔裤"
        | "休闲裤"
        | "运动裤"
        | "短裤"
        | "阔腿裤"
        | "西裤"
        | "紧身裤"
        | "工装裤"
        | "短裙"
        | "半身裙"
        | "长裙"
        | "连衣裙"
        | "百褶裙"
        | "A字裙"
        | "羽绒服"
        | "大衣"
        | "风衣"
        | "夹克"
        | "棉服"
        | "西装"
        | "皮衣"
        | "冲锋衣"
        | "防晒衣"
        | "开衫"
        | "运动鞋"
        | "休闲鞋"
        | "高跟鞋"
        | "平底鞋"
        | "凉鞋"
        | "拖鞋"
        | "皮鞋"
        | "短靴"
        | "长靴"
        | "帆布鞋"
        | "板鞋"
        | "包包"
        | "帽子"
        | "围巾"
        | "丝巾"
        | "手套"
        | "腰带"
        | "耳饰"
        | "发饰"
        | "墨镜"
        | "手表"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      clothing_category: ["上衣", "下装", "外套", "鞋", "配饰"],
      clothing_color: [
        "黑色",
        "白色",
        "灰色",
        "米色",
        "棕色",
        "卡其色",
        "红色",
        "粉色",
        "橙色",
        "黄色",
        "绿色",
        "蓝色",
        "紫色",
        "藏青色",
        "酒红色",
        "军绿色",
        "驼色",
        "花色",
        "条纹",
        "格纹",
      ],
      clothing_material: [
        "棉",
        "牛仔",
        "针织",
        "羽绒",
        "西装料",
        "雪纺",
        "丝绸",
        "皮革",
        "麻",
        "涤纶",
        "羊毛",
        "灯芯绒",
        "尼龙",
      ],
      clothing_season: ["春夏", "秋冬", "四季皆宜"],
      clothing_style: [
        "休闲",
        "通勤",
        "运动",
        "极简",
        "甜酷",
        "韩系",
        "日系",
        "街头",
        "复古",
        "优雅",
      ],
      clothing_sub_category: [
        "T恤",
        "衬衫",
        "背心",
        "毛衣",
        "卫衣",
        "针织衫",
        "打底衫",
        "马甲",
        "Polo衫",
        "牛仔裤",
        "休闲裤",
        "运动裤",
        "短裤",
        "阔腿裤",
        "西裤",
        "紧身裤",
        "工装裤",
        "短裙",
        "半身裙",
        "长裙",
        "连衣裙",
        "百褶裙",
        "A字裙",
        "羽绒服",
        "大衣",
        "风衣",
        "夹克",
        "棉服",
        "西装",
        "皮衣",
        "冲锋衣",
        "防晒衣",
        "开衫",
        "运动鞋",
        "休闲鞋",
        "高跟鞋",
        "平底鞋",
        "凉鞋",
        "拖鞋",
        "皮鞋",
        "短靴",
        "长靴",
        "帆布鞋",
        "板鞋",
        "包包",
        "帽子",
        "围巾",
        "丝巾",
        "手套",
        "腰带",
        "耳饰",
        "发饰",
        "墨镜",
        "手表",
      ],
    },
  },
} as const
