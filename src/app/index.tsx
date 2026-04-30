/**
 * Minimal repro for the pinch-block-pager gesture conflict.
 *
 * Scenario that triggers the bug:
 *   1. Pinch to zoom in (zoom > 1) on an item → release
 *   2. Pinch to zoom out below 1x on the same item → release (snaps back to 1x)
 *   3. Try to swipe/scroll the FlatList by dragging on the inner colored box
 *   → Expected: FlatList scrolls
 *   → Actual: FlatList does NOT scroll; the inner area is unresponsive
 *
 * Swiping on the outer grey padding area (outside the coloured box) still works
 * because that region is outside the inner GestureDetector.
 *
 * Key wiring (verbatim from the carousel, pre-fix):
 *   - FlatList wrapped in <GestureDetector gesture={pagerNativeGesture}>
 *   - Each item: useSimultaneousGestures(pinch, pan, doubleTap)
 *   - pinch: block: pagerNativeGesture
 *   - pan:   block: pagerNativeGesture, enabled: isZoomed
 *
 * Dependencies:
 *   react-native-gesture-handler ^3.0.0-beta.3
 *   react-native-reanimated       4.x
 */

import { useState } from "react";
import {
  FlatList,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import {
  GestureDetector,
  GestureHandlerRootView,
  useNativeGesture,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from "react-native-gesture-handler";
import Animated, {
  DerivedValue,
  SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

// ─── constants ───────────────────────────────────────────────────────────────

const ZOOM_EPSILON = 0.001;
const MIN_SCALE = 0.8;
const MAX_SCALE = 6;
const SPRING = { overshootClamping: true } as const;

const COLORS = ["#E57373", "#81C784", "#64B5F6", "#FFD54F", "#BA68C8"];
const ITEMS = COLORS.map((color, i) => ({ id: String(i), color }));

const VIEWABILITY_CONFIG = {
  itemVisiblePercentThreshold: 60,
  minimumViewTime: 0,
} as const;

// ─── root ────────────────────────────────────────────────────────────────────

export default function MinimalPinchPagerRepro() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <Pager />
    </GestureHandlerRootView>
  );
}

// ─── pager ───────────────────────────────────────────────────────────────────

function Pager() {
  const { width, height } = useWindowDimensions();

  // Root-level shared values — mirrors Carousel.tsx
  const zoom = useSharedValue(1);
  const isZoomed = useDerivedValue(() => zoom.get() > 1 + ZOOM_EPSILON);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedZoom = useSharedValue(1);
  const savedTranslateX = useSharedValue(0);
  const savedTranslateY = useSharedValue(0);
  const activeIndexSV = useSharedValue(0);

  // The native gesture wrapping the FlatList — mirrors Carousel.tsx + Pager.tsx
  const pagerNativeGesture = useNativeGesture({});

  const sharedValues = {
    zoom,
    isZoomed,
    translateX,
    translateY,
    savedZoom,
    savedTranslateX,
    savedTranslateY,
    activeIndexSV,
  };

  return (
    <GestureDetector gesture={pagerNativeGesture}>
      <FlatList
        data={ITEMS}
        keyExtractor={(item) => item.id}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        getItemLayout={(_, index) => ({
          length: width,
          offset: width * index,
          index,
        })}
        viewabilityConfig={VIEWABILITY_CONFIG}
        onViewableItemsChanged={({ viewableItems }) => {
          const first = viewableItems[0];
          if (first?.index != null) activeIndexSV.set(first.index);
        }}
        renderItem={({ item, index }) => (
          <PagerItem
            index={index}
            color={item.color}
            width={width}
            height={height}
            pagerNativeGesture={pagerNativeGesture}
            sharedValues={sharedValues}
          />
        )}
      />
    </GestureDetector>
  );
}

// ─── item ─────────────────────────────────────────────────────────────────────

type SharedValues = {
  zoom: SharedValue<number>;
  isZoomed: DerivedValue<boolean>;
  translateX: SharedValue<number>;
  translateY: SharedValue<number>;
  savedZoom: SharedValue<number>;
  savedTranslateX: SharedValue<number>;
  savedTranslateY: SharedValue<number>;
  activeIndexSV: SharedValue<number>;
};

type PagerItemProps = {
  index: number;
  color: string;
  width: number;
  height: number;
  pagerNativeGesture: ReturnType<typeof useNativeGesture>;
  sharedValues: SharedValues;
};

function PagerItem({
  index,
  color,
  width,
  height,
  pagerNativeGesture,
  sharedValues,
}: PagerItemProps) {
  const {
    zoom,
    isZoomed,
    translateX,
    translateY,
    savedZoom,
    savedTranslateX,
    savedTranslateY,
    activeIndexSV,
  } = sharedValues;

  // ── pinch ────────────────────────────────────────────────────────────────
  const pinch = usePinchGesture({
    block: pagerNativeGesture,
    onBegin: () => {
      savedZoom.set(zoom.get());
      savedTranslateX.set(translateX.get());
      savedTranslateY.set(translateY.get());
    },
    onUpdate: (e) => {
      if (e.numberOfPointers !== undefined && e.numberOfPointers < 2) return;
      zoom.set(
        Math.min(Math.max(savedZoom.get() * e.scale, MIN_SCALE), MAX_SCALE),
      );
    },
    onDeactivate: () => {
      if (zoom.get() <= 1 + ZOOM_EPSILON) {
        zoom.set(withSpring(1, SPRING));
        translateX.set(withSpring(0, SPRING));
        translateY.set(withSpring(0, SPRING));
      }
    },
  });

  const [isZoomedState, setIsZoomedState] = useState(false);
  useAnimatedReaction(
    () => isZoomed.get(),
    (isZoomedNow) => {
      scheduleOnRN(setIsZoomedState, isZoomedNow);
    },
  );

  // ── pan ──────────────────────────────────────────────────────────────────
  // Pre-fix: pan also has block: pagerNativeGesture.
  // Hypothesis: this leaves a stale block relation on the pager after zoom
  // returns to 1x, so the FlatList can no longer scroll via the inner area.
  const pan = usePanGesture({
    block: pagerNativeGesture,
    enabled: isZoomed,
    // enabled: isZoomedState,
    minPointers: 1,
    maxPointers: 1,
    onTouchesDown: () => {
      console.log("pan onTouchesDown", { isZoomed: isZoomed.get() });
    },
    onBegin: () => {
      savedTranslateX.set(translateX.get());
      savedTranslateY.set(translateY.get());
    },
    onUpdate: (e) => {
      translateX.set(savedTranslateX.get() + e.translationX);
      translateY.set(savedTranslateY.get() + e.translationY);
    },
    onDeactivate: () => {
      translateX.set(withSpring(0, SPRING));
      translateY.set(withSpring(0, SPRING));
    },
  });

  // ── double tap ───────────────────────────────────────────────────────────
  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    requireToFail: pinch,
    onActivate: () => {
      if (zoom.get() > 1 + ZOOM_EPSILON) {
        zoom.set(withSpring(1, SPRING));
        translateX.set(withSpring(0, SPRING));
        translateY.set(withSpring(0, SPRING));
      } else {
        zoom.set(withSpring(2.5, SPRING));
      }
    },
  });

  const composed = useSimultaneousGestures(pinch, pan, doubleTap);

  // Only the active item applies the transform — mirrors CarouselItem.tsx
  const animatedStyle = useAnimatedStyle(() => {
    if (activeIndexSV.get() !== index) {
      return {
        transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }],
      };
    }
    return {
      transform: [
        { translateX: translateX.get() },
        { translateY: translateY.get() },
        { scale: zoom.get() },
      ],
    };
  });

  const PADDING = 40;

  return (
    <View style={[styles.page, { width, height }]}>
      <GestureDetector gesture={composed}>
        <Animated.View
          style={[
            styles.innerBox,
            {
              backgroundColor: color,
              width: width - PADDING * 2,
              height: height - PADDING * 2,
            },
            animatedStyle,
          ]}
        >
          <Text style={styles.label}>
            Pinch · Pan · DoubleTap{"\n"}swipe here to test pager
          </Text>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

// ─── styles ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#333" },
  page: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#555",
  },
  innerBox: {
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "600",
    textAlign: "center",
    lineHeight: 24,
  },
});
