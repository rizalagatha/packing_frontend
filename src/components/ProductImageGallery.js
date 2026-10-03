import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  useContext,
} from 'react';
import {
  View,
  Text,
  Image,
  FlatList,
  Modal,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import {AuthContext} from '../context/AuthContext';
import {getBazarProductImagesApi} from '../api/ApiService';
import {useResponsive} from '../hooks/useResponsive';

const RETAIL_DOMAIN = 'https://retail.kaosanofficial.com';

export const buildImageUrl = gambarUrl => {
  if (!gambarUrl) {
    return null;
  }
  if (gambarUrl.startsWith('http')) {
    return gambarUrl;
  }
  const path = gambarUrl.startsWith('/') ? gambarUrl : `/${gambarUrl}`;
  return `${RETAIL_DOMAIN}${path}`;
};

const ProductImageGallery = ({
  kode,
  firstImage,
  height,
  accentColor = '#1565C0',
}) => {
  const {userToken} = useContext(AuthContext);
  const {width: winWidth, height: winHeight} = useResponsive();

  const [images, setImages] = useState([]);
  const [index, setIndex] = useState(0);
  const [boxWidth, setBoxWidth] = useState(0);
  const [viewerVisible, setViewerVisible] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);
  const listRef = useRef(null);
  const activeKodeRef = useRef('');

  useEffect(() => {
    activeKodeRef.current = kode;
    setIndex(0);
    const first = buildImageUrl(firstImage);
    setImages(first ? [first] : []);
    if (!kode) {
      return;
    }
    const loadAll = async () => {
      try {
        const res = await getBazarProductImagesApi(kode, userToken);
        if (activeKodeRef.current !== kode) {
          return;
        }
        const urls = (res.data.data || [])
          .map(url => buildImageUrl(url))
          .filter(Boolean);
        if (urls.length > 0) {
          setImages(urls);
        }
      } catch (error) {
        console.log('Gagal load gambar produk:', error);
      }
    };
    loadAll();
  }, [kode, firstImage, userToken]);

  const goToImage = useCallback(
    target => {
      if (target < 0 || target >= images.length) {
        return;
      }
      listRef.current?.scrollToIndex({index: target, animated: true});
      setIndex(target);
    },
    [images.length],
  );

  const openViewer = () => {
    if (images.length === 0) {
      return;
    }
    setViewerIndex(index);
    setViewerVisible(true);
  };

  const closeViewer = () => {
    setViewerVisible(false);
    setIndex(viewerIndex);
    if (boxWidth > 0) {
      listRef.current?.scrollToIndex({index: viewerIndex, animated: false});
    }
  };

  const boxStyle = {height};
  const dotActiveStyle = {backgroundColor: accentColor};
  const slideStyle = {width: boxWidth, height};
  const viewerSlideStyle = {width: winWidth, height: winHeight};

  return (
    <View
      style={[styles.box, boxStyle]}
      onLayout={e => setBoxWidth(e.nativeEvent.layout.width)}>
      {images.length > 0 && boxWidth > 0 ? (
        <FlatList
          ref={listRef}
          data={images}
          horizontal
          pagingEnabled
          scrollEnabled={images.length > 1}
          nestedScrollEnabled={true}
          showsHorizontalScrollIndicator={false}
          style={styles.list}
          keyExtractor={(url, idx) => `${idx}-${url}`}
          getItemLayout={(_, i) => ({
            length: boxWidth,
            offset: boxWidth * i,
            index: i,
          })}
          onMomentumScrollEnd={e =>
            setIndex(Math.round(e.nativeEvent.contentOffset.x / boxWidth))
          }
          renderItem={({item}) => (
            <TouchableOpacity activeOpacity={1} onPress={openViewer}>
              <Image
                source={{uri: item}}
                style={slideStyle}
                resizeMode="contain"
                resizeMethod="resize"
              />
            </TouchableOpacity>
          )}
        />
      ) : (
        <Icon name="image" size={48} color="#D0D0D0" />
      )}

      {images.length > 1 && (
        <>
          {index > 0 && (
            <TouchableOpacity
              style={[styles.arrow, styles.arrowLeft]}
              onPress={() => goToImage(index - 1)}>
              <Icon name="chevron-left" size={22} color="#fff" />
            </TouchableOpacity>
          )}
          {index < images.length - 1 && (
            <TouchableOpacity
              style={[styles.arrow, styles.arrowRight]}
              onPress={() => goToImage(index + 1)}>
              <Icon name="chevron-right" size={22} color="#fff" />
            </TouchableOpacity>
          )}
          <View style={styles.counter}>
            <Text style={styles.counterText}>
              {index + 1}/{images.length}
            </Text>
          </View>
          <View style={styles.dots}>
            {images.map((url, idx) => (
              <View
                key={`${idx}-${url}`}
                style={[styles.dot, idx === index && dotActiveStyle]}
              />
            ))}
          </View>
        </>
      )}

      <Modal
        visible={viewerVisible}
        animationType="fade"
        statusBarTranslucent={true}
        onRequestClose={closeViewer}>
        <View style={styles.viewerContainer}>
          <FlatList
            data={images}
            horizontal
            pagingEnabled
            initialScrollIndex={viewerIndex}
            showsHorizontalScrollIndicator={false}
            keyExtractor={(url, idx) => `v-${idx}-${url}`}
            getItemLayout={(_, i) => ({
              length: winWidth,
              offset: winWidth * i,
              index: i,
            })}
            onMomentumScrollEnd={e =>
              setViewerIndex(
                Math.round(e.nativeEvent.contentOffset.x / winWidth),
              )
            }
            renderItem={({item}) => (
              <ScrollView
                style={viewerSlideStyle}
                maximumZoomScale={3}
                minimumZoomScale={1}
                centerContent={true}
                showsHorizontalScrollIndicator={false}
                showsVerticalScrollIndicator={false}>
                <Image
                  source={{uri: item}}
                  style={viewerSlideStyle}
                  resizeMode="contain"
                  resizeMethod="resize"
                />
              </ScrollView>
            )}
          />
          <TouchableOpacity style={styles.viewerClose} onPress={closeViewer}>
            <Icon name="x" size={24} color="#fff" />
          </TouchableOpacity>
          {images.length > 1 && (
            <View style={styles.viewerCounter}>
              <Text style={styles.viewerCounterText}>
                {viewerIndex + 1}/{images.length}
              </Text>
            </View>
          )}
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  box: {
    width: '100%',
    backgroundColor: '#FAFAFA',
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  list: {width: '100%'},
  arrow: {
    position: 'absolute',
    top: '50%',
    marginTop: -18,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  arrowLeft: {left: 8},
  arrowRight: {right: 8},
  counter: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  counterText: {color: '#fff', fontSize: 11, fontWeight: 'bold'},
  dots: {
    position: 'absolute',
    bottom: 8,
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: 'rgba(0,0,0,0.2)',
  },
  dotActive: {backgroundColor: '#1565C0'},
  viewerContainer: {flex: 1, backgroundColor: '#000'},
  viewerClose: {
    position: 'absolute',
    top: 40,
    right: 16,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  viewerCounter: {
    position: 'absolute',
    top: 48,
    left: 16,
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  viewerCounterText: {color: '#fff', fontSize: 12, fontWeight: 'bold'},
});

export default ProductImageGallery;
