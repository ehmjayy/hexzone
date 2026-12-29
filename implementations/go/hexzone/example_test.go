package hexzone_test

import (
	"fmt"
	"log"

	"github.com/ehmjayy/hexzone/implementations/go/hexzone"
)

func ExampleFromLatLon() {
	code, err := hexzone.FromLatLon(37.7749, -122.4194, 8)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(code)
	fmt.Println(len(code))
	// Output:
	// 175bc875
	// 8
}

func ExampleFormat() {
	pretty, err := hexzone.Format("1e1f60f5a3b2")
	if err != nil {
		log.Fatal(err)
	}
	uri, err := hexzone.ToURI(pretty)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(pretty)
	fmt.Println(uri)
	// Output:
	// △1e1f6-0f5a3-b2
	// hexzone:1e1f60f5a3b2
}

func ExampleEdgeNeighbors() {
	edges, err := hexzone.EdgeNeighbors("1")
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(edges)
	// Output:
	// [4 2 5]
}
