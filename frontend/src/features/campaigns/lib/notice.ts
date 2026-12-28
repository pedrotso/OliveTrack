/** Router state set by the form, start and close pages when they open the campaign after saving. */
export interface CampaignNoticeState {
  notice?: 'created' | 'started' | 'reopened'
}
