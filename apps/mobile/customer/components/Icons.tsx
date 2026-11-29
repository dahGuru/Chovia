import React from "react";
import Svg, { Circle, Path, Polyline, Rect } from "react-native-svg";
import { COLORS } from "../utils/theme";

interface IconProps {
  size?: number;
  color?: string;
  filled?: boolean;
}

export const SparkleIcon: React.FC<IconProps> = ({ size = 16, color = COLORS.primary }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M12 2L14.4 9.6L22 12L14.4 14.4L12 22L9.6 14.4L2 12L9.6 9.6L12 2Z"
      stroke={color}
      strokeWidth={1.8}
      strokeLinejoin="round"
    />
  </Svg>
);

export const CheckIcon: React.FC<IconProps> = ({ size = 16, color = COLORS.primary }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Polyline
      points="20 6 9 17 4 12"
      stroke={color}
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const ClockIcon: React.FC<IconProps> = ({ size = 20, color = COLORS.primary }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="12" cy="12" r="9" stroke={color} strokeWidth={1.8} />
    <Polyline
      points="12 7 12 12 15.5 14"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const BikeIcon: React.FC<IconProps> = ({ size = 20, color = COLORS.white }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="5.5" cy="17.5" r="3" stroke={color} strokeWidth={1.8} />
    <Circle cx="18.5" cy="17.5" r="3" stroke={color} strokeWidth={1.8} />
    <Path
      d="M15 6H17.5L19 11.5M5.5 17.5L9.5 10H15L18.5 17.5M9.5 10L7.5 6H5"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const MinusIcon: React.FC<IconProps> = ({ size = 12, color = COLORS.white }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M5 12H19" stroke={color} strokeWidth={2.5} strokeLinecap="round" />
  </Svg>
);

export const PlusIcon: React.FC<IconProps> = ({ size = 12, color = COLORS.white }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M12 5V19M5 12H19" stroke={color} strokeWidth={2.5} strokeLinecap="round" />
  </Svg>
);

export const BackIcon: React.FC<IconProps> = ({ size = 20, color = COLORS.deep }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M19 12H5M11 6L5 12L11 18"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const ChevronRightIcon: React.FC<IconProps> = ({ size = 18, color = COLORS.deep }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M9 18L15 12L9 6"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const MailIcon: React.FC<IconProps> = ({ size = 20, color = COLORS.subtle }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect x="3" y="5" width="18" height="14" rx="2.5" stroke={color} strokeWidth={1.7} />
    <Path d="M4 7L12 13L20 7" stroke={color} strokeWidth={1.7} strokeLinecap="round" />
  </Svg>
);

export const LockIcon: React.FC<IconProps> = ({ size = 20, color = COLORS.subtle }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect x="4" y="11" width="16" height="10" rx="2.5" stroke={color} strokeWidth={1.7} />
    <Path
      d="M8 11V7C8 4.79 9.79 3 12 3C14.21 3 16 4.79 16 7V11"
      stroke={color}
      strokeWidth={1.7}
      strokeLinecap="round"
    />
  </Svg>
);

export const UserIcon: React.FC<IconProps> = ({ size = 20, color = COLORS.subtle }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="12" cy="8" r="4" stroke={color} strokeWidth={1.7} />
    <Path
      d="M4.5 20C5.8 16.8 8.6 15 12 15C15.4 15 18.2 16.8 19.5 20"
      stroke={color}
      strokeWidth={1.7}
      strokeLinecap="round"
    />
  </Svg>
);

export const PhoneIcon: React.FC<IconProps> = ({ size = 20, color = COLORS.subtle }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M22 16.92V19.92C22 20.99 21.1 21.86 20.03 21.82C10.5 21.24 2.76 13.5 2.18 3.97C2.14 2.9 3.01 2 4.08 2H7.08C7.98 2 8.75 2.62 8.95 3.5L9.71 6.95C9.88 7.72 9.57 8.51 8.94 8.98L7.29 10.22C8.72 13.03 10.97 15.28 13.78 16.71L15.02 15.06C15.49 14.43 16.28 14.12 17.05 14.29L20.5 15.05C21.38 15.25 22 16.02 22 16.92Z"
      stroke={color}
      strokeWidth={1.7}
      strokeLinejoin="round"
    />
  </Svg>
);

export const EyeIcon: React.FC<IconProps & { off?: boolean }> = ({
  size = 20,
  color = COLORS.subtle,
  off = false,
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M2 12C3.8 7.9 7.6 5.5 12 5.5C16.4 5.5 20.2 7.9 22 12C20.2 16.1 16.4 18.5 12 18.5C7.6 18.5 3.8 16.1 2 12Z"
      stroke={color}
      strokeWidth={1.7}
    />
    <Circle cx="12" cy="12" r="3" stroke={color} strokeWidth={1.7} />
    {off && <Path d="M3 21L21 3" stroke={color} strokeWidth={1.7} strokeLinecap="round" />}
  </Svg>
);

export const PinIcon: React.FC<IconProps> = ({ size = 20, color = COLORS.primary }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M12 21C16 17.2 19 13.8 19 10C19 6.13 15.87 3 12 3C8.13 3 5 6.13 5 10C5 13.8 8 17.2 12 21Z"
      stroke={color}
      strokeWidth={1.8}
    />
    <Circle cx="12" cy="10" r="2.5" stroke={color} strokeWidth={1.8} />
  </Svg>
);

export const BellIcon: React.FC<IconProps> = ({ size = 20, color = COLORS.deep }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M18 8A6 6 0 0 0 6 8C6 15 3 17 3 17H21C21 17 18 15 18 8ZM13.73 21A2 2 0 0 1 10.27 21"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const SearchIcon: React.FC<IconProps> = ({ size = 20, color = COLORS.subtle }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="11" cy="11" r="7" stroke={color} strokeWidth={1.8} />
    <Path d="M20 20L16.2 16.2" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
  </Svg>
);

export const HeartIcon: React.FC<IconProps> = ({
  size = 20,
  color = COLORS.deep,
  filled = false,
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? "#EF4444" : "none"}>
    <Path
      d="M12 20.5C12 20.5 4 15.3 4 9.6C4 6.9 6.1 4.8 8.7 4.8C10.2 4.8 11.5 5.6 12 6.7C12.5 5.6 13.8 4.8 15.3 4.8C17.9 4.8 20 6.9 20 9.6C20 15.3 12 20.5 12 20.5Z"
      stroke={filled ? "#EF4444" : color}
      strokeWidth={1.8}
      strokeLinejoin="round"
    />
  </Svg>
);

export const StarIcon: React.FC<IconProps> = ({ size = 14, color = COLORS.gold }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
    <Path d="M12 2L14.9 8.6L22 9.3L16.6 14L18.2 21L12 17.3L5.8 21L7.4 14L2 9.3L9.1 8.6L12 2Z" />
  </Svg>
);

export const HomeTabIcon: React.FC<IconProps> = ({
  size = 24,
  color = COLORS.muted,
  filled = false,
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? color : "none"}>
    <Path
      d="M3 10.5L12 3L21 10.5V20C21 20.55 20.55 21 20 21H15V14.5H9V21H4C3.45 21 3 20.55 3 20V10.5Z"
      stroke={color}
      strokeWidth={1.8}
      strokeLinejoin="round"
    />
  </Svg>
);

export const MenuTabIcon: React.FC<IconProps> = ({ size = 24, color = COLORS.muted }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M7 3V10C7 11.66 8.34 13 10 13V21M10 3V10M13 3V10"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M17 3C18.66 3 20 4.8 20 7.5C20 9.5 18.66 11 17 11V21"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const OrdersTabIcon: React.FC<IconProps> = ({
  size = 24,
  color = COLORS.muted,
  filled = false,
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? color : "none"}>
    <Rect
      x="5"
      y="3.5"
      width="14"
      height="17"
      rx="2.5"
      stroke={color}
      strokeWidth={1.8}
    />
    <Path
      d="M8.5 8.5H15.5M8.5 12.5H15.5M8.5 16.5H12.5"
      stroke={filled ? COLORS.white : color}
      strokeWidth={1.8}
      strokeLinecap="round"
    />
  </Svg>
);

export const ProfileTabIcon: React.FC<IconProps> = ({
  size = 24,
  color = COLORS.muted,
  filled = false,
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? color : "none"}>
    <Circle cx="12" cy="8" r="4" stroke={color} strokeWidth={1.8} />
    <Path
      d="M4.5 20C5.8 16.8 8.6 15 12 15C15.4 15 18.2 16.8 19.5 20"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
    />
  </Svg>
);

export const CartBagIcon: React.FC<IconProps> = ({ size = 20, color = COLORS.white }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M6 8H18L19 20H5L6 8Z"
      stroke={color}
      strokeWidth={1.8}
      strokeLinejoin="round"
    />
    <Path
      d="M9 8V6C9 4.34 10.34 3 12 3C13.66 3 15 4.34 15 6V8"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
    />
  </Svg>
);

export const MicIcon: React.FC<IconProps> = ({ size = 20, color = COLORS.subtle }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect x="9" y="3" width="6" height="11" rx="3" stroke={color} strokeWidth={1.8} />
    <Path
      d="M5 11C5 14.87 8.13 18 12 18C15.87 18 19 14.87 19 11M12 18V21M9 21H15"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
    />
  </Svg>
);

export const EditIcon: React.FC<IconProps> = ({ size = 20, color = COLORS.deep }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M14 4L20 10L9 21H3V15L14 4Z"
      stroke={color}
      strokeWidth={1.8}
      strokeLinejoin="round"
    />
  </Svg>
);

export const SettingsIcon: React.FC<IconProps> = ({ size = 20, color = COLORS.deep }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="12" cy="12" r="3" stroke={color} strokeWidth={1.8} />
    <Path
      d="M19.4 15A1.65 1.65 0 0 0 19.73 16.82L19.79 16.88A2 2 0 1 1 16.96 19.71L16.9 19.65A1.65 1.65 0 0 0 15.08 19.32A1.65 1.65 0 0 0 14 20.85V21A2 2 0 1 1 10 21V20.91A1.65 1.65 0 0 0 8.92 19.38A1.65 1.65 0 0 0 7.1 19.71L7.04 19.77A2 2 0 1 1 4.21 16.94L4.27 16.88A1.65 1.65 0 0 0 4.6 15.06A1.65 1.65 0 0 0 3.09 14H3A2 2 0 1 1 3 10H3.09A1.65 1.65 0 0 0 4.62 8.92A1.65 1.65 0 0 0 4.29 7.1L4.23 7.04A2 2 0 1 1 7.06 4.21L7.12 4.27A1.65 1.65 0 0 0 8.94 4.6H9A1.65 1.65 0 0 0 10 3.09V3A2 2 0 1 1 14 3V3.09A1.65 1.65 0 0 0 15.06 4.6A1.65 1.65 0 0 0 16.88 4.27L16.94 4.21A2 2 0 1 1 19.77 7.04L19.71 7.1A1.65 1.65 0 0 0 19.38 8.92V9A1.65 1.65 0 0 0 20.91 10H21A2 2 0 1 1 21 14H20.91A1.65 1.65 0 0 0 19.4 15Z"
      stroke={color}
      strokeWidth={1.7}
      strokeLinejoin="round"
    />
  </Svg>
);

export const DiscountIcon: React.FC<IconProps> = ({ size = 20, color = COLORS.primary }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M20.59 13.41L13.42 20.58C12.64 21.36 11.37 21.36 10.59 20.58L3.41 13.41C3.04 13.04 2.83 12.53 2.83 12V4.83C2.83 3.73 3.73 2.83 4.83 2.83H12C12.53 2.83 13.04 3.04 13.41 3.41L20.59 10.59C21.37 11.37 21.37 12.63 20.59 13.41Z"
      stroke={color}
      strokeWidth={1.8}
      strokeLinejoin="round"
    />
    <Circle cx="7.5" cy="7.5" r="1.2" fill={color} />
  </Svg>
);

export const CardIcon: React.FC<IconProps> = ({ size = 20, color = COLORS.deep }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect x="2.5" y="5" width="19" height="14" rx="2.5" stroke={color} strokeWidth={1.8} />
    <Path d="M2.5 10H21.5" stroke={color} strokeWidth={1.8} />
    <Path d="M6.5 15H10.5" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
  </Svg>
);

export const HelpQuestionIcon: React.FC<IconProps> = ({ size = 20, color = COLORS.deep }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="12" cy="12" r="9" stroke={color} strokeWidth={1.8} />
    <Path
      d="M9.5 9.5C9.5 8.12 10.62 7 12 7C13.38 7 14.5 8.12 14.5 9.5C14.5 10.6 13.7 11.3 12.7 11.8C12.2 12.05 12 12.4 12 13V13.5"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
    />
    <Circle cx="12" cy="16.5" r="1" fill={color} />
  </Svg>
);

export const CloseIcon: React.FC<IconProps> = ({ size = 20, color = COLORS.deep }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M18 6L6 18M6 6L18 18"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const ChatIcon: React.FC<IconProps> = ({ size = 20, color = COLORS.deep }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M21 12C21 16.42 16.97 20 12 20C10.5 20 9.08 19.67 7.83 19.08L3 20.5L4.42 16.42C3.52 15.13 3 13.62 3 12C3 7.58 7.03 4 12 4C16.97 4 21 7.58 21 12Z"
      stroke={color}
      strokeWidth={1.8}
      strokeLinejoin="round"
    />
  </Svg>
);

export const ShopIcon: React.FC<IconProps> = ({ size = 16, color = COLORS.white }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M3 9L5 4H19L21 9M3 9V11C3 12.66 4.34 14 6 14C7.66 14 9 12.66 9 11C9 12.66 10.34 14 12 14C13.66 14 15 12.66 15 11C15 12.66 16.34 14 18 14C19.66 14 21 12.66 21 11V9M5 14V20H19V14"
      stroke={color}
      strokeWidth={1.8}
      strokeLinejoin="round"
    />
  </Svg>
);

export const FlameIcon: React.FC<IconProps> = ({ size = 20, color = COLORS.primary }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M12 2C12 2 7 7.2 7 12.5C7 15.54 9.24 18 12 18C14.76 18 17 15.54 17 12.5C17 10.4 15.9 8.6 14.5 7.2C14.5 7.2 14.1 9.5 12.5 9.5C11.2 9.5 12 6.5 12 2Z"
      fill={color}
    />
  </Svg>
);
