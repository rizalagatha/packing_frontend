import * as KaosanAssets from './LogoStruk';
import * as KF1Assets from './LogoStrukKF1';

export const getStrukAssets = cabang => {
  if (cabang === 'KF1') {
    return KF1Assets;
  }
  return KaosanAssets;
};
