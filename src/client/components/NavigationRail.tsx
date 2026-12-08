import React from 'react';
import type { Capabilities, CaseRecord } from '../../shared/schemas.js';
import type { UiStrings } from '../../shared/i18n.js';
import type { TabKey } from '../constants/workspaceConfig.js';
import { BrandMark } from './BrandMark.js';
import {
  ActionPlanIcon,
  CloseIcon,
  DocumentIcon,
  EmergencyIcon,
  HealthcareIcon,
  PanelToggleIcon,
  PrivacyIcon,
  StartIcon,
  SummaryIcon,
  UnderstandingIcon,
  VerificationIcon,
} from './NavIcons.js';

export interface NavigationRailProps {
  activeTab: TabKey;
  caseRecord: CaseRecord | null;
  capabilities: Capabilities;
  strings: UiStrings;
  railExpanded: boolean;
  mobileDrawerOpen: boolean;
  isAnalyzing: boolean;
  isLoadingReplay: boolean;
  isCalmSafetyContext: boolean;
  desktopToggleRef: React.RefObject<HTMLButtonElement | null>;
  onNavigateTab: (nextTab: TabKey) => void;
  onToggleRailExpanded: () => void;
  onCloseMobileDrawer: () => void;
  onTabListKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  onModeShortcut: (mode: 'healthcare' | 'emergency') => void;
  onLoadDevSyntheticCase?: () => void;
}

export const NavigationRail: React.FC<NavigationRailProps> = ({
  activeTab,
  caseRecord,
  capabilities,
  strings,
  railExpanded,
  mobileDrawerOpen,
  isAnalyzing,
  isLoadingReplay,
  isCalmSafetyContext,
  desktopToggleRef,
  onNavigateTab,
  onToggleRailExpanded,
  onCloseMobileDrawer,
  onTabListKeyDown,
  onModeShortcut,
  onLoadDevSyntheticCase,
}) => {
  return (
    <header
      id="nav-rail-drawer"
      className={`app-header${railExpanded ? ' app-header--expanded' : ''}${
        mobileDrawerOpen ? ' app-header--mobile-open' : ''
      }`}
    >
      <div className="rail-inner">
        <div className="rail-top-area">
          <div className="rail-brand-row">
            <button
              type="button"
              className="brand-trigger"
              onClick={() => onNavigateTab('COMPOSER')}
              aria-label="SAHAAY — go to Start"
              title="SAHAAY — Start"
            >
              <BrandMark size={24} animated={isAnalyzing} calmMode={isCalmSafetyContext} />
              <span className="brand-wordmark rail-label-text">SAHAAY</span>
            </button>
            <button
              ref={desktopToggleRef}
              type="button"
              className="rail-toggle-btn rail-toggle-btn--desktop"
              aria-expanded={railExpanded}
              aria-controls="nav-rail-drawer"
              aria-label={railExpanded ? 'Collapse navigation rail' : 'Expand navigation rail'}
              title={railExpanded ? 'Collapse navigation' : 'Expand navigation'}
              onClick={onToggleRailExpanded}
            >
              <PanelToggleIcon size={17} />
            </button>
            <button
              type="button"
              className="rail-toggle-btn rail-toggle-btn--mobile-close"
              aria-label="Close navigation menu"
              onClick={onCloseMobileDrawer}
            >
              <CloseIcon size={18} />
            </button>
          </div>

          <nav aria-label="Case navigation" className="rail-group">
            <span className="rail-group-label rail-label-text">Workspace</span>
            <div
              className="nav-tabs"
              role="tablist"
              aria-label="Case views"
              onKeyDown={onTabListKeyDown}
            >
              <button
                id="tab-composer"
                type="button"
                role="tab"
                tabIndex={activeTab === 'COMPOSER' ? 0 : -1}
                aria-selected={activeTab === 'COMPOSER'}
                aria-controls="panel-composer"
                className="tab-btn"
                title="Start / Input"
                onClick={() => onNavigateTab('COMPOSER')}
              >
                <StartIcon size={18} />
                <span className="rail-item-label">Start / Input</span>
              </button>
              {caseRecord && (
                <>
                  <button
                    id="tab-understanding"
                    type="button"
                    role="tab"
                    tabIndex={activeTab === 'UNDERSTANDING' ? 0 : -1}
                    aria-selected={activeTab === 'UNDERSTANDING'}
                    aria-controls="panel-understanding"
                    className="tab-btn"
                    title={strings.understandingTab}
                    onClick={() => onNavigateTab('UNDERSTANDING')}
                  >
                    <UnderstandingIcon size={18} />
                    <span className="rail-item-label">{strings.understandingTab}</span>
                  </button>
                  <button
                    id="tab-action-plan"
                    type="button"
                    role="tab"
                    tabIndex={activeTab === 'ACTION_PLAN' ? 0 : -1}
                    aria-selected={activeTab === 'ACTION_PLAN'}
                    aria-controls="panel-action-plan"
                    className="tab-btn"
                    title={strings.actionPlanTab}
                    onClick={() => onNavigateTab('ACTION_PLAN')}
                  >
                    <ActionPlanIcon size={18} />
                    <span className="rail-item-label">{strings.actionPlanTab}</span>
                  </button>
                  {capabilities.featureFlags.verificationUiEnabled && (
                    <button
                      id="tab-verification"
                      type="button"
                      role="tab"
                      tabIndex={activeTab === 'VERIFICATION' ? 0 : -1}
                      aria-selected={activeTab === 'VERIFICATION'}
                      aria-controls="panel-verification"
                      className="tab-btn"
                      title={strings.verificationTab}
                      onClick={() => onNavigateTab('VERIFICATION')}
                    >
                      <VerificationIcon size={18} />
                      <span className="rail-item-label">{strings.verificationTab}</span>
                    </button>
                  )}
                  <button
                    id="tab-summary"
                    type="button"
                    role="tab"
                    tabIndex={activeTab === 'SUMMARY' ? 0 : -1}
                    aria-selected={activeTab === 'SUMMARY'}
                    aria-controls="panel-summary"
                    className="tab-btn"
                    title={strings.summaryShareTab}
                    onClick={() => onNavigateTab('SUMMARY')}
                  >
                    <SummaryIcon size={18} />
                    <span className="rail-item-label">{strings.summaryShareTab}</span>
                  </button>
                </>
              )}
              <button
                id="tab-privacy"
                type="button"
                role="tab"
                tabIndex={activeTab === 'PRIVACY' ? 0 : -1}
                aria-selected={activeTab === 'PRIVACY'}
                aria-controls="panel-privacy"
                className="tab-btn"
                title={strings.privacyTab}
                onClick={() => onNavigateTab('PRIVACY')}
              >
                <PrivacyIcon size={18} />
                <span className="rail-item-label">{strings.privacyTab}</span>
              </button>
            </div>
          </nav>

          <div className="rail-group" aria-label="Modes and safety shortcuts">
            <span className="rail-group-label rail-label-text">Modes &amp; Safety</span>
            <div className="rail-modes-row">
              {capabilities.featureFlags.healthcareModuleEnabled && (
                <button
                  type="button"
                  className={`rail-mode-btn${
                    activeTab === 'UNDERSTANDING' && Boolean(caseRecord?.healthcareSummary)
                      ? ' rail-mode-btn--active'
                      : ''
                  }`}
                  title="Healthcare Navigation"
                  disabled={isLoadingReplay || isAnalyzing}
                  onClick={() => onModeShortcut('healthcare')}
                >
                  <HealthcareIcon size={18} />
                  <span className="rail-item-label">Healthcare</span>
                </button>
              )}
              {capabilities.featureFlags.emergencyModuleEnabled && (
                <button
                  type="button"
                  className={`rail-mode-btn${
                    activeTab === 'UNDERSTANDING' && Boolean(caseRecord?.emergencyGuidance?.length)
                      ? ' rail-mode-btn--active'
                      : ''
                  }`}
                  title="Emergency & Disaster"
                  disabled={isLoadingReplay || isAnalyzing}
                  onClick={() => onModeShortcut('emergency')}
                >
                  <EmergencyIcon size={18} />
                  <span className="rail-item-label">Emergency</span>
                </button>
              )}
              {import.meta.env.DEV && onLoadDevSyntheticCase && (
                <button
                  type="button"
                  className="rail-mode-btn"
                  title="Synthetic Case"
                  onClick={onLoadDevSyntheticCase}
                >
                  <DocumentIcon size={18} />
                  <span className="rail-item-label">Synthetic Case</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="rail-footer">
          <div className="rail-session-pill" title="Ephemeral RAM Session">
            <span className="rail-session-dot" aria-hidden="true" />
            <span className="rail-label-text">Ephemeral RAM Session</span>
          </div>
        </div>
      </div>
    </header>
  );
};
