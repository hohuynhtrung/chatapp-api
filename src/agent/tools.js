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
};
