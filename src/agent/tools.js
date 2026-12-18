// Mỗi action: description và params dùng để dạy agent, validate kiểm tra tham số,
// run (tùy chọn) là hàm thực thi và trả kết quả cho agent ở vòng lặp kế tiếp.
export const actions = {
  respond: {
    description: "Trả lời người dùng và kết thúc vòng lặp.",
    params: { message: "string, nội dung trả lời" },
    validate: (p) =>
      typeof p?.message === "string" && p.message.trim()
        ? null
        : "params.message phải là chuỗi không rỗng",
  },
  get_current_time: {
    description: "Lấy ngày giờ hiện tại (giờ Việt Nam).",
    params: {},
    validate: () => null,
    run: async () => ({
      now: new Date().toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }),
    }),
  },
};
