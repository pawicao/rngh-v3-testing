import { StyleSheet } from "react-native";
import {
  GestureDetector,
  GestureHandlerRootView,
  usePinchGesture,
} from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";

export default function SimplePinchRepro() {
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);

  const pinch = usePinchGesture({
    onBegin: () => {
      console.log("pinch begin");
      savedScale.set(scale.get());
    },
    onUpdate: (e) => {
      scale.set(savedScale.get() * e.scale);
    },
    onDeactivate: () => {
      scale.set(withSpring(1, { overshootClamping: true }));
    },
  });

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
  }));

  return (
    <GestureHandlerRootView style={styles.root}>
      <GestureDetector gesture={pinch}>
        <Animated.View style={[styles.box, animatedStyle]} />
      </GestureDetector>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#333",
  },
  box: {
    width: 200,
    height: 200,
    backgroundColor: "#E57373",
    borderRadius: 16,
  },
});
