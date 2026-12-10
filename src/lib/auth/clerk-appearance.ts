export const TRACO_CLERK_APPEARANCE = {
  variables: {
    colorPrimary: "#202123",
    colorBackground: "#FFFFFF",
    colorText: "#171717",
    colorTextSecondary: "#737373",
    colorInputBackground: "#FFFFFF",
    colorInputText: "#171717",
    colorDanger: "#B84545",
    colorSuccess: "#67B54B",
    borderRadius: "16px",
    fontFamily: "inherit",
  },
  elements: {
    rootBox: "w-full",
    cardBox: "w-full shadow-none",
    card: "w-full border-0 bg-transparent p-0 shadow-none",
    headerTitle: "hidden",
    headerSubtitle: "hidden",
    socialButtonsBlockButton:
      "min-h-[46px] rounded-full border border-[#DDDDDD] bg-[#202123] text-white hover:bg-[#101010] transition-colors shadow-none",
    socialButtonsBlockButtonText: "text-sm font-medium text-white",
    formButtonPrimary:
      "min-h-[46px] rounded-full bg-[#202123] text-white hover:bg-[#101010] shadow-none text-sm font-medium",
    formFieldInput:
      "min-h-[44px] rounded-xl border border-[#DDDDDD] bg-white text-base text-[#171717] focus:border-[#202123] focus:ring-0",
    footer: "bg-transparent pt-3",
    footerActionLink: "text-[#171717] font-medium hover:text-[#3E7E26]",
  },
} as const;
