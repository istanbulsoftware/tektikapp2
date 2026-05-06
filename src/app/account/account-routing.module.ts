import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { AccountPage } from './account.page';
import { AccountAddressesPage } from './account-addresses.page';
import { AccountProfileEditPage } from './account-profile-edit.page';
import { AccountSettingsPage } from './account-settings.page';
import { AccountReviewsPage } from './account-reviews.page';
import { AccountCompletedJobsPage } from './account-completed-jobs.page';

const routes: Routes = [
  { path: '', component: AccountPage },
  { path: 'addresses', component: AccountAddressesPage },
  { path: 'profile-edit', component: AccountProfileEditPage },
  { path: 'settings', component: AccountSettingsPage },
  { path: 'reviews', component: AccountReviewsPage },
  { path: 'completed-jobs', component: AccountCompletedJobsPage },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class AccountPageRoutingModule {}
