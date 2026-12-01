import React, {useEffect, useRef, useState} from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Linking,
  StatusBar,
} from 'react-native';
import {
  Camera,
  useCameraDevice,
  useCodeScanner,
} from 'react-native-vision-camera';
import Icon from 'react-native-vector-icons/Feather';

const COOLDOWN_MS = 1000;

const BarcodeScannerModal = ({
  visible,
  onClose,
  onScanned,
  status,
  cartCount,
  resultContent,
}) => {
  const device = useCameraDevice('back');
  const [hasPermission, setHasPermission] = useState(false);
  const [permissionChecked, setPermissionChecked] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const lastScanRef = useRef({code: '', at: 0});
  const busyRef = useRef(false);

  const cameraRef = useRef(null);

  const lockFocusToCenter = async () => {
    try {
      await cameraRef.current?.focus({x: 180, y: 320});
    } catch (e) {
      console.log('Fokus kamera gagal:', e);
    }
  };

  useEffect(() => {
    if (!visible) {
      setTorchOn(false);
      return;
    }
    lastScanRef.current = {code: '', at: 0};
    busyRef.current = false;

    let active = true;
    const askPermission = async () => {
      const result = await Camera.requestCameraPermission();
      if (active) {
        setHasPermission(result === 'granted');
        setPermissionChecked(true);
      }
    };
    askPermission();
    return () => {
      active = false;
    };
  }, [visible]);

  const codeScanner = useCodeScanner({
    codeTypes: [
      'ean-13',
      'ean-8',
      'upc-a',
      'upc-e',
      'code-128',
      'code-39',
      'code-93',
      'itf',
      'qr',
    ],
    onCodeScanned: codes => {
      const value = codes[0]?.value;
      if (!value || busyRef.current) {
        return;
      }
      const now = Date.now();
      const last = lastScanRef.current;
      if (now - last.at < COOLDOWN_MS) {
        return;
      }
      lastScanRef.current = {code: value, at: now};
      busyRef.current = true;
      Promise.resolve(onScanned(value)).finally(() => {
        busyRef.current = false;
      });
    },
  });

  const renderBody = () => {
    if (!visible) {
      return null;
    }
    if (!permissionChecked) {
      return <View style={styles.center} />;
    }
    if (!hasPermission) {
      return (
        <View style={styles.center}>
          <Icon name="camera-off" size={48} color="#fff" />
          <Text style={styles.centerText}>
            Izin kamera belum diberikan. Aktifkan di pengaturan aplikasi.
          </Text>
          <TouchableOpacity
            style={styles.settingsBtn}
            onPress={() => Linking.openSettings()}>
            <Text style={styles.settingsBtnText}>Buka Pengaturan</Text>
          </TouchableOpacity>
        </View>
      );
    }
    if (!device) {
      return (
        <View style={styles.center}>
          <Text style={styles.centerText}>Kamera tidak ditemukan.</Text>
        </View>
      );
    }
    return (
      <View style={styles.flex1}>
        <Camera
          ref={cameraRef}
          style={StyleSheet.absoluteFill}
          device={device}
          isActive={visible}
          codeScanner={codeScanner}
          torch={torchOn && device.hasTorch ? 'on' : 'off'}
          enableZoomGesture={false}
          onInitialized={lockFocusToCenter}
        />
        <View style={styles.frameWrapper} pointerEvents="box-none">
          <TouchableOpacity
            style={styles.frame}
            activeOpacity={1}
            onPress={lockFocusToCenter}
          />
          <Text style={styles.hintText}>Ketuk kotak untuk fokus ulang</Text>
        </View>
      </View>
    );
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      statusBarTranslucent={true}
      onRequestClose={onClose}>
      <StatusBar hidden={visible} />
      <View style={styles.container}>
        {renderBody()}

        <View style={styles.topBar}>
          <TouchableOpacity style={styles.roundBtn} onPress={onClose}>
            <Icon name="x" size={22} color="#fff" />
          </TouchableOpacity>
          {cartCount !== undefined && cartCount !== null ? (
            <View style={styles.cartPill}>
              <Icon name="shopping-cart" size={14} color="#fff" />
              <Text style={styles.cartPillText}>{cartCount} item</Text>
            </View>
          ) : (
            <View />
          )}
          <TouchableOpacity
            style={styles.roundBtn}
            onPress={() => setTorchOn(prev => !prev)}>
            <Icon name="zap" size={20} color={torchOn ? '#FFD600' : '#fff'} />
          </TouchableOpacity>
        </View>

        <View style={styles.bottomBar}>
          {resultContent || null}
          {status ? (
            <View
              style={[
                styles.statusBox,
                status.ok ? styles.statusBoxOk : styles.statusBoxFail,
              ]}>
              <Icon
                name={status.ok ? 'check-circle' : 'alert-circle'}
                size={18}
                color="#fff"
              />
              <Text style={styles.statusText} numberOfLines={2}>
                {status.text}
              </Text>
            </View>
          ) : null}
          <TouchableOpacity style={styles.doneBtn} onPress={onClose}>
            <Text style={styles.doneBtnText}>SELESAI</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#000'},
  flex1: {flex: 1},
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 30,
  },
  centerText: {
    color: '#fff',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 14,
  },
  settingsBtn: {
    marginTop: 16,
    backgroundColor: '#E91E63',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
  },
  settingsBtnText: {color: '#fff', fontWeight: 'bold'},

  frameWrapper: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
  },
  frame: {
    width: '75%',
    height: 160,
    borderWidth: 3,
    borderColor: '#fff',
    borderRadius: 16,
  },
  hintText: {
    color: '#fff',
    fontSize: 12,
    marginTop: 12,
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },

  topBar: {
    position: 'absolute',
    top: 40,
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  roundBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  cartPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
  },
  cartPillText: {color: '#fff', fontSize: 12, fontWeight: 'bold'},

  bottomBar: {
    position: 'absolute',
    bottom: 30,
    left: 16,
    right: 16,
    gap: 10,
  },
  statusBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
  },
  statusBoxOk: {backgroundColor: 'rgba(46,125,50,0.95)'},
  statusBoxFail: {backgroundColor: 'rgba(211,47,47,0.95)'},
  statusText: {flex: 1, color: '#fff', fontSize: 13, fontWeight: '600'},
  doneBtn: {
    backgroundColor: '#E91E63',
    height: 50,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  doneBtnText: {color: '#fff', fontWeight: 'bold', fontSize: 15},
});

export default BarcodeScannerModal;
