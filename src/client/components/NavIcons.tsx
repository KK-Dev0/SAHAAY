import React from 'react';

interface IconProps {
  size?: number;
  className?: string;
}

const baseProps = (size: number, className?: string) => ({
  width: size,
  height: size,
  viewBox: '0 0 20 20',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true as const,
  className: className ? `nav-icon ${className}` : 'nav-icon',
});

export const StartIcon: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M3.5 9.5L10 3.5L16.5 9.5" />
    <path d="M5.5 8.5V16.2H14.5V8.5" />
  </svg>
);

export const UnderstandingIcon: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="3.5" y="3.5" width="13" height="13" rx="2.5" />
    <path d="M6.8 7.5H13.2" />
    <path d="M6.8 10.5H13.2" />
    <path d="M6.8 13.5H10.4" />
  </svg>
);

export const ActionPlanIcon: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M4 6.5L5.6 8.1L8.5 5.2" />
    <path d="M10.5 6.8H16" />
    <path d="M4 13L5.6 14.6L8.5 11.7" />
    <path d="M10.5 13.3H16" />
  </svg>
);

export const VerificationIcon: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M10 2.8L15.8 5.2V9.8C15.8 13.4 13.3 16.1 10 17.3C6.7 16.1 4.2 13.4 4.2 9.8V5.2L10 2.8Z" />
    <path d="M7.5 10.1L9.2 11.8L12.8 8.2" />
  </svg>
);

export const SummaryIcon: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M12.5 3.5H16.5V7.5" />
    <path d="M9.5 10.5L16.2 3.8" />
    <path d="M15.5 11.5V15.5C15.5 16.1 15 16.5 14.5 16.5H4.5C4 16.5 3.5 16.1 3.5 15.5V5.5C3.5 5 4 4.5 4.5 4.5H8.5" />
  </svg>
);

export const PrivacyIcon: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="4.5" y="9" width="11" height="7.5" rx="2" />
    <path d="M7 9V6.5C7 4.8 8.3 3.5 10 3.5C11.7 3.5 13 4.8 13 6.5V9" />
  </svg>
);

export const HealthcareIcon: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M3 10.2H6.2L8 6.2L11.4 14L13.2 10.2H17" />
  </svg>
);

export const EmergencyIcon: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M10 3.4L16.8 15.6H3.2L10 3.4Z" />
    <path d="M10 8.2V11.4" />
    <circle cx="10" cy="13.7" r="0.6" fill="currentColor" stroke="none" />
  </svg>
);

export const PanelToggleIcon: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="3" y="3.5" width="14" height="13" rx="2.5" />
    <path d="M8 3.5V16.5" />
  </svg>
);

export const MenuIcon: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M3.5 6H16.5" />
    <path d="M3.5 10H16.5" />
    <path d="M3.5 14H16.5" />
  </svg>
);

export const CloseIcon: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M5 5L15 15" />
    <path d="M15 5L5 15" />
  </svg>
);

export const PlusIcon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M10 4.2V15.8" />
    <path d="M4.2 10H15.8" />
  </svg>
);

export const DocumentIcon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M5.5 3.5H11.5L15 7V16.5H5.5V3.5Z" />
    <path d="M11.5 3.5V7H15" />
  </svg>
);

export const MicIcon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="7.5" y="3.2" width="5" height="8.6" rx="2.5" />
    <path d="M5 9.8C5 12.6 7.2 14.6 10 14.6C12.8 14.6 15 12.6 15 9.8" />
    <path d="M10 14.6V17" />
  </svg>
);

export const PaperclipIcon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M14.2 8.8L8.4 14.6C7 16 4.8 16 3.4 14.6C2 13.2 2 11 3.4 9.6L10.3 2.7C11.3 1.7 12.9 1.7 13.9 2.7C14.9 3.7 14.9 5.3 13.9 6.3L7.2 13C6.7 13.5 5.9 13.5 5.4 13C4.9 12.5 4.9 11.7 5.4 11.2L11 5.6" />
  </svg>
);

export const ArrowUpIcon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M10 15.5V4.5" />
    <path d="M5.5 9L10 4.5L14.5 9" />
  </svg>
);

export const ImageIcon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="3" y="4" width="14" height="12" rx="2.2" />
    <circle cx="7.2" cy="8" r="1.1" fill="currentColor" stroke="none" />
    <path d="M3.5 14L7.8 9.8L11.2 13L13.5 10.8L16.5 13.8" />
  </svg>
);

export const CameraIcon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M3.5 7.2C3.5 6.3 4.2 5.6 5.1 5.6H6.8L7.8 4.2H12.2L13.2 5.6H14.9C15.8 5.6 16.5 6.3 16.5 7.2V14.4C16.5 15.3 15.8 16 14.9 16H5.1C4.2 16 3.5 15.3 3.5 14.4V7.2Z" />
    <circle cx="10" cy="10.7" r="2.6" />
  </svg>
);

export const AudioFileIcon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M8.5 14.5V5.5L15.5 4V13" />
    <circle cx="6.5" cy="14.5" r="2" />
    <circle cx="13.5" cy="13" r="2" />
  </svg>
);
