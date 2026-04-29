import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import {
  FlatList,
  GestureDetector,
  GestureHandlerRootView,
  useNativeGesture,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
  type NativeGesture,
} from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
} from "react-native-reanimated";

/** Matches `Carousel` — same object is used on the pager and as `block` on item gestures. */
const PAGER_NATIVE_GESTURE_CONFIG = {} as const;

const REPRO_PAGE_KEYS = ["0", "1", "2", "3", "4"] as const;

type ZoomablePageProps = {
  pageWidth: number;
  pageHeight: number;
  pagerNativeGesture: NativeGesture;
  label: string;
};

/**
 * Minimal zoomable cell: SVs + `useAnimatedStyle`, pinch/pan/double-tap composed with
 * `block: pagerNativeGesture` — same wiring pattern as `CarouselItem` + `Pager`.
 */
function ZoomablePage({
  pageWidth,
  pageHeight,
  pagerNativeGesture,
  label,
}: ZoomablePageProps) {
  const scale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const savedScale = useSharedValue(1);
  const savedTx = useSharedValue(0);
  const savedTy = useSharedValue(0);

  const isZoomed = useDerivedValue(() => scale.get() > 1.01);

  const pinch = usePinchGesture({
    block: pagerNativeGesture,
    onBegin: () => {
      savedScale.set(scale.get());
    },
    onUpdate: (e) => {
      scale.set(savedScale.get() * e.scale);
    },
  });

  const pan = usePanGesture({
    block: pagerNativeGesture,
    enabled: isZoomed,
    onBegin: () => {
      savedTx.set(tx.get());
      savedTy.set(ty.get());
    },
    onUpdate: (e) => {
      tx.set(savedTx.get() + e.translationX);
      ty.set(savedTy.get() + e.translationY);
    },
  });

  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    requireToFail: pinch,
    onFinalize: () => {
      scale.set(1);
      tx.set(0);
      ty.set(0);
    },
  });

  const gesture = useSimultaneousGestures(pinch, pan, doubleTap);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: tx.get() },
      { translateY: ty.get() },
      { scale: scale.get() },
    ],
  }));

  return (
    <View style={[styles.page, { width: pageWidth, height: pageHeight }]}>
      <GestureDetector gesture={gesture}>
        <Animated.View style={[styles.slot, animatedStyle]}>
          <Text style={styles.label}>{label}</Text>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

export default function PagerGestureWorkletsReproScreen() {
  const { width, height } = useWindowDimensions();
  const pagerNativeGesture = useNativeGesture(PAGER_NATIVE_GESTURE_CONFIG);

  return (
    <GestureHandlerRootView>
      <GestureDetector gesture={pagerNativeGesture}>
        <FlatList
          data={[...REPRO_PAGE_KEYS]}
          keyExtractor={(k) => k}
          horizontal
          pagingEnabled
          style={styles.list}
          windowSize={3}
          initialNumToRender={2}
          maxToRenderPerBatch={2}
          removeClippedSubviews
          getItemLayout={(_, index) => ({
            length: width,
            offset: width * index,
            index,
          })}
          renderItem={({ item }) => (
            <ZoomablePage
              pageWidth={width}
              pageHeight={height}
              pagerNativeGesture={pagerNativeGesture}
              label={`Page ${item}`}
            />
          )}
        />
      </GestureDetector>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  page: {
    backgroundColor: "#1a1a1a",
    justifyContent: "center",
    alignItems: "center",
  },
  slot: {
    width: "85%",
    height: "70%",
    borderRadius: 16,
    backgroundColor: "coral",
    justifyContent: "center",
    alignItems: "center",
    overflow: "visible",
  },
  label: { color: "#111", fontSize: 18, fontWeight: "600" },
});
